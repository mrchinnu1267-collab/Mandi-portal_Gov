from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal
import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.integrations.base import ProviderError
from app.integrations.ogd import OGDCurrentDailyPriceProvider
from app.models import (
    Commodity,
    CommodityVariety,
    DataSource,
    District,
    Mandi,
    MandiPrice,
    PriceHistory,
    State,
    SynchronizationLog,
)
from app.models.entities import utcnow
from app.services.alert_service import evaluate_alerts
from app.services.normalization import (
    UNION_TERRITORIES,
    canonical_state,
    clean_text,
    normalize_name,
    stable_key,
    state_display_name,
)
from app.services.seed_service import ensure_rbac_and_sources


logger = logging.getLogger("bmc.sync")


def _get_source(db: Session, code: str) -> DataSource:
    source = db.scalar(select(DataSource).where(DataSource.code == code))
    if not source:
        ensure_rbac_and_sources(db)
        source = db.scalar(select(DataSource).where(DataSource.code == code))
    if not source:
        raise RuntimeError(f"Data source {code} is not configured")
    return source


class _MasterCaches:
    def __init__(self, db: Session):
        self.db = db
        self.states = {
            canonical_state(s.normalized_name): s for s in db.scalars(select(State)).all()
        }
        self.districts = {
            (d.state_id, d.normalized_name): d for d in db.scalars(select(District)).all()
        }
        self.mandis = {
            (m.district_id, m.normalized_name): m for m in db.scalars(select(Mandi)).all()
        }
        self.commodities = {c.normalized_name: c for c in db.scalars(select(Commodity)).all()}
        self.varieties = {
            (commodity_id, normalized_name)
            for commodity_id, normalized_name in db.execute(
                select(CommodityVariety.commodity_id, CommodityVariety.normalized_name)
            ).all()
        }

    def state(self, raw_name: str) -> State:
        norm = canonical_state(raw_name)
        state = self.states.get(norm)
        if state is None:
            state = State(
                name=state_display_name(norm, raw_name),
                normalized_name=norm,
                is_ut=norm in UNION_TERRITORIES,
            )
            self.db.add(state)
            self.db.flush()
            self.states[norm] = state
        return state

    def district(self, state: State, raw_name: str) -> District:
        norm = normalize_name(raw_name)
        key = (state.id, norm)
        district = self.districts.get(key)
        if district is None:
            district = District(
                state_id=state.id, name=clean_text(raw_name, 160), normalized_name=norm
            )
            self.db.add(district)
            self.db.flush()
            self.districts[key] = district
        return district

    def mandi(self, state: State, district: District, raw_name: str) -> Mandi:
        norm = normalize_name(raw_name)
        key = (district.id, norm)
        mandi = self.mandis.get(key)
        if mandi is None:
            mandi = Mandi(
                state_id=state.id,
                district_id=district.id,
                name=clean_text(raw_name, 240),
                normalized_name=norm,
            )
            self.db.add(mandi)
            self.db.flush()
            self.mandis[key] = mandi
        return mandi

    def commodity(self, raw_name: str) -> Commodity:
        norm = normalize_name(raw_name)
        commodity = self.commodities.get(norm)
        if commodity is None:
            commodity = Commodity(name=clean_text(raw_name, 200), normalized_name=norm)
            self.db.add(commodity)
            self.db.flush()
            self.commodities[norm] = commodity
        return commodity

    def ensure_variety(self, commodity: Commodity, raw_name: str) -> None:
        norm = normalize_name(raw_name)
        if not norm or (commodity.id, norm) in self.varieties:
            return
        self.db.add(
            CommodityVariety(
                commodity_id=commodity.id,
                name=clean_text(raw_name, 240),
                normalized_name=norm,
            )
        )
        self.varieties.add((commodity.id, norm))


def _apply_ogd_records(
    db: Session, records, source: DataSource
) -> dict[str, Any]:
    caches = _MasterCaches(db)
    existing_prices = {
        (
            p.mandi_id,
            p.commodity_id,
            p.variety,
            p.grade,
            p.market_date,
            p.record_type,
        ): p
        for p in db.scalars(select(MandiPrice).where(MandiPrice.source_id == source.id)).all()
    }
    existing_history = {
        h.source_record_key: h
        for h in db.scalars(select(PriceHistory).where(PriceHistory.source_id == source.id)).all()
    }
    stats = {
        "inserted": 0,
        "updated": 0,
        "unchanged": 0,
        "batch_duplicates": 0,
        "history_inserted": 0,
        "history_updated": 0,
    }
    batch_keys: set[tuple] = set()
    now = utcnow()
    for index, rec in enumerate(records):
        state = caches.state(rec.state)
        district = caches.district(state, rec.district)
        mandi = caches.mandi(state, district, rec.market)
        commodity = caches.commodity(rec.commodity)
        caches.ensure_variety(commodity, rec.variety)
        variety = clean_text(rec.variety, 200)
        grade = clean_text(rec.grade, 120)
        natural_key = (
            mandi.id,
            commodity.id,
            variety,
            grade,
            rec.market_date,
            rec.record_type,
        )
        if natural_key in batch_keys:
            stats["batch_duplicates"] += 1
            continue
        batch_keys.add(natural_key)
        price = existing_prices.get(natural_key)
        record_key = stable_key(
            source.code,
            mandi.id,
            commodity.id,
            variety,
            grade,
            rec.market_date,
            rec.record_type,
        )
        history = existing_history.get(record_key)
        values = {
            "min_price": rec.min_price,
            "max_price": rec.max_price,
            "modal_price": rec.modal_price,
            "price_unit": rec.price_unit,
        }
        if price is None:
            price = MandiPrice(
                mandi_id=mandi.id,
                commodity_id=commodity.id,
                state_id=state.id,
                district_id=district.id,
                variety=variety,
                grade=grade,
                market_date=rec.market_date,
                min_price=rec.min_price,
                max_price=rec.max_price,
                modal_price=rec.modal_price,
                price_unit=rec.price_unit,
                arrival_qty=None,
                arrival_unit=None,
                source_id=source.id,
                source_record_id=record_key,
                record_type=rec.record_type,
                is_original=True,
                review_status="unreviewed",
                observed_at=now,
                last_updated_at=now,
            )
            db.add(price)
            existing_prices[natural_key] = price
            stats["inserted"] += 1
        else:
            changed = any(getattr(price, field) != value for field, value in values.items())
            if changed:
                for field, value in values.items():
                    setattr(price, field, value)
                price.observed_at = now
                price.last_updated_at = now
                stats["updated"] += 1
            else:
                price.last_updated_at = now
                stats["unchanged"] += 1
        if history is None:
            history = PriceHistory(
                mandi_id=mandi.id,
                commodity_id=commodity.id,
                state_id=state.id,
                district_id=district.id,
                variety=variety,
                grade=grade,
                market_date=rec.market_date,
                min_price=rec.min_price,
                max_price=rec.max_price,
                modal_price=rec.modal_price,
                avg_price=None,
                price_unit=rec.price_unit,
                source_id=source.id,
                source_record_key=record_key,
                record_type=rec.record_type,
                is_original=True,
                observed_at=now,
            )
            db.add(history)
            existing_history[record_key] = history
            stats["history_inserted"] += 1
        elif any(getattr(history, field) != value for field, value in values.items()):
            for field, value in values.items():
                setattr(history, field, value)
            history.observed_at = now
            stats["history_updated"] += 1
        if index and index % 750 == 0:
            db.flush()
            logger.info("OGD sync buffered %s/%s records", index, len(records))
    db.flush()
    stats["duplicates_skipped"] = stats["unchanged"] + stats["batch_duplicates"]
    return stats


def run_ogd_sync(
    db: Session,
    *,
    provider: OGDCurrentDailyPriceProvider | None = None,
    initiated_by=None,
    post_process: bool = True,
) -> SynchronizationLog:
    source = _get_source(db, "OGD_MANDI_DAILY")
    log = SynchronizationLog(
        source_id=source.id, status="running", initiated_by=initiated_by, details={}
    )
    db.add(log)
    db.commit()
    log_id = log.id
    owns_provider = provider is None
    provider = provider or OGDCurrentDailyPriceProvider()
    try:
        result = provider.fetch()
        log.pages_fetched = result.pages_fetched
        log.retry_count = result.retry_count
        log.records_fetched = result.total_reported or len(result.records)
        log.records_rejected = result.rejected_total or len(result.rejected)
        log.records_accepted = len(result.records)
        log.details = {
            "provider_metadata": result.metadata,
            "rejected_count": result.rejected_total or len(result.rejected),
            "rejected_samples": result.rejected[:20],
            "rejection_reasons": dict(Counter(r.get("reason", "unknown") for r in result.rejected)),
            "provider_deduplicated_same_normalized_key": result.deduplicated,
        }
        stats = _apply_ogd_records(db, result.records, source)
        log.inserted = stats["inserted"]
        log.updated = stats["updated"]
        log.duplicates_skipped = stats["duplicates_skipped"]
        log.details = {**log.details, **stats}
        log.status = "partial" if (result.rejected_total or result.rejected) else "success"
        log.finished_at = utcnow()
        log.error_message = None
        source.last_sync_at = log.finished_at
        if log.status in ("success", "partial"):
            source.last_success_at = log.finished_at
        db.commit()
        if post_process:
            post_errors: list[str] = []
            try:
                summary = evaluate_alerts(db)
                log.details = {**log.details, "alerts_created": summary}
            except Exception as exc:  # post-processing must not erase a successful ingest
                db.rollback()
                post_errors.append(f"alerts: {exc}")
                logger.exception("Alert evaluation failed after sync")
            try:
                from app.analytics.anomalies import detect_and_store_anomalies

                anomalies = detect_and_store_anomalies(db)
                log.details = {**log.details, "anomalies_flagged": anomalies}
            except Exception as exc:
                db.rollback()
                post_errors.append(f"anomalies: {exc}")
                logger.exception("Anomaly detection failed after sync")
            if post_errors:
                log.details = {**log.details, "post_processing_errors": post_errors}
            db.add(log)
            db.commit()
        db.refresh(log)
        return log
    except ProviderError as exc:
        db.rollback()
        log = db.get(SynchronizationLog, log_id)
        log.status = "failed"
        log.finished_at = utcnow()
        log.retry_count = exc.retry_count
        log.error_message = str(exc)[:2000]
        log.details = {**(log.details or {}), "failure_details": exc.details}
        source = db.get(DataSource, source.id)
        if source:
            source.last_sync_at = log.finished_at
        db.commit()
        db.refresh(log)
        return log
    except Exception as exc:
        db.rollback()
        logger.exception("OGD synchronization failed")
        log = db.get(SynchronizationLog, log_id)
        log.status = "failed"
        log.finished_at = utcnow()
        log.error_message = f"{exc.__class__.__name__}: {exc}"[:2000]
        source = db.get(DataSource, source.id)
        if source:
            source.last_sync_at = log.finished_at
        db.commit()
        db.refresh(log)
        return log
    finally:
        if owns_provider:
            provider.close()
