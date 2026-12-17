from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
import statistics
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.serializers import iso, num
from app.models import (
    AnomalyAlert,
    Commodity,
    DataSource,
    District,
    Mandi,
    MandiPrice,
    PriceHistory,
    State,
    SynchronizationLog,
)


def scope_conditions(model, scope: dict[str, int | None] | None) -> list:
    if not scope:
        return []
    conditions = []
    if scope.get("state_id"):
        conditions.append(model.state_id == scope["state_id"])
    if scope.get("district_id") and hasattr(model, "district_id"):
        conditions.append(model.district_id == scope["district_id"])
    if scope.get("mandi_id") and hasattr(model, "mandi_id"):
        conditions.append(model.mandi_id == scope["mandi_id"])
    return conditions


def _latest_date(db: Session, scope: dict[str, int | None] | None = None) -> date | None:
    conditions = [
        MandiPrice.record_type == "daily_reported",
        MandiPrice.modal_price.is_not(None),
    ] + scope_conditions(MandiPrice, scope)
    return db.scalar(select(func.max(MandiPrice.market_date)).where(*conditions))


def _source_payloads(db: Session) -> list[dict[str, Any]]:
    sources = db.scalars(select(DataSource).order_by(DataSource.id)).all()
    items = []
    for source in sources:
        latest_log = db.scalar(
            select(SynchronizationLog)
            .where(SynchronizationLog.source_id == source.id)
            .order_by(SynchronizationLog.started_at.desc(), SynchronizationLog.id.desc())
            .limit(1)
        )
        items.append(
            {
                "id": source.id,
                "code": source.code,
                "name": source.name,
                "organization": source.organization,
                "source_url": source.source_url,
                "license_name": source.license_name,
                "license_url": source.license_url,
                "description": source.description,
                "is_official": source.is_official,
                "is_active": source.is_active,
                "last_sync_at": iso(source.last_sync_at),
                "last_success_at": iso(source.last_success_at),
                "latest_run": {
                    "id": latest_log.id,
                    "status": latest_log.status,
                    "started_at": iso(latest_log.started_at),
                    "finished_at": iso(latest_log.finished_at),
                    "inserted": latest_log.inserted,
                    "updated": latest_log.updated,
                    "records_fetched": latest_log.records_fetched,
                    "records_rejected": latest_log.records_rejected,
                    "error_message": latest_log.error_message,
                }
                if latest_log
                else None,
                "integration_status": (
                    "verified_live"
                    if source.last_success_at and source.code == "OGD_MANDI_DAILY"
                    else "optional_history"
                    if source.code == "AGMARKNET_LASTWEEK"
                    else "configuration_placeholder"
                ),
            }
        )
    return items


def _movements(
    db: Session, scope: dict[str, int | None] | None, limit: int = 8
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    conditions = [
        PriceHistory.modal_price.is_not(None),
        PriceHistory.record_type.in_(("daily_reported", "weekly_modal_history")),
    ] + scope_conditions(PriceHistory, scope)
    rows = db.execute(
        select(
            PriceHistory.commodity_id,
            PriceHistory.market_date,
            func.avg(PriceHistory.modal_price).label("avg_modal"),
            func.count(PriceHistory.id).label("observations"),
        )
        .where(*conditions)
        .group_by(PriceHistory.commodity_id, PriceHistory.market_date)
        .order_by(PriceHistory.commodity_id, PriceHistory.market_date)
    ).all()
    names = dict(db.execute(select(Commodity.id, Commodity.name)).all())
    series: dict[int, list[tuple[date, float, int]]] = defaultdict(list)
    for commodity_id, market_date, avg_modal, observations in rows:
        series[int(commodity_id)].append((market_date, float(avg_modal), int(observations)))
    movement = []
    for commodity_id, points in series.items():
        if len(points) < 2:
            continue
        previous = points[-2]
        latest = points[-1]
        if not previous[1]:
            continue
        pct = (latest[1] - previous[1]) / previous[1] * 100
        movement.append(
            {
                "commodity_id": commodity_id,
                "commodity_name": names.get(commodity_id, "Unknown"),
                "previous_date": previous[0].isoformat(),
                "latest_date": latest[0].isoformat(),
                "previous_avg_modal": round(previous[1], 2),
                "latest_avg_modal": round(latest[1], 2),
                "change_pct": round(pct, 2),
                "latest_observations": latest[2],
            }
        )
    gainers = sorted([m for m in movement if m["change_pct"] > 0], key=lambda m: -m["change_pct"])[:limit]
    losers = sorted([m for m in movement if m["change_pct"] < 0], key=lambda m: m["change_pct"])[:limit]
    return gainers, losers


def build_overview(db: Session, scope: dict[str, int | None] | None = None) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    latest = _latest_date(db, scope)
    conditions = [
        MandiPrice.record_type == "daily_reported",
        MandiPrice.modal_price.is_not(None),
    ] + scope_conditions(MandiPrice, scope)
    if latest:
        conditions.append(MandiPrice.market_date == latest)

    aggregate = db.execute(
        select(
            func.count(MandiPrice.id),
            func.count(func.distinct(MandiPrice.state_id)),
            func.count(func.distinct(MandiPrice.district_id)),
            func.count(func.distinct(MandiPrice.mandi_id)),
            func.count(func.distinct(MandiPrice.commodity_id)),
            func.avg(MandiPrice.modal_price),
            func.avg(MandiPrice.min_price),
            func.avg(MandiPrice.max_price),
        ).where(*conditions)
    ).one()
    represented_state_ids = [
        row[0]
        for row in db.execute(
            select(func.distinct(MandiPrice.state_id)).where(*conditions)
        ).all()
    ]
    uts = 0
    if represented_state_ids:
        uts = db.scalar(
            select(func.count(State.id)).where(
                State.id.in_(represented_state_ids), State.is_ut.is_(True)
            )
        ) or 0
    master_conditions = [Mandi.is_active.is_(True)] + scope_conditions(Mandi, scope)
    master_mandis = db.scalar(select(func.count(Mandi.id)).where(*master_conditions)) or 0
    mandis_reporting = int(aggregate[3] or 0)
    coverage = round(mandis_reporting / master_mandis * 100, 1) if master_mandis else 0.0

    state_rows = db.execute(
        select(
            MandiPrice.state_id,
            State.name,
            func.count(MandiPrice.id),
            func.count(func.distinct(MandiPrice.mandi_id)),
            func.count(func.distinct(MandiPrice.commodity_id)),
            func.avg(MandiPrice.min_price),
            func.avg(MandiPrice.max_price),
            func.avg(MandiPrice.modal_price),
        )
        .join(State, State.id == MandiPrice.state_id)
        .where(*conditions)
        .group_by(MandiPrice.state_id, State.name)
        .order_by(func.count(MandiPrice.id).desc())
    ).all()
    state_stats = [
        {
            "state_id": row[0],
            "state_name": row[1],
            "daily_records": int(row[2] or 0),
            "reporting_mandis": int(row[3] or 0),
            "commodities": int(row[4] or 0),
            "avg_min_price": num(row[5]),
            "avg_max_price": num(row[6]),
            "avg_modal_price": num(row[7]),
        }
        for row in state_rows
    ]
    commodity_rows = db.execute(
        select(
            MandiPrice.commodity_id,
            Commodity.name,
            func.count(MandiPrice.id),
            func.count(func.distinct(MandiPrice.mandi_id)),
            func.count(func.distinct(MandiPrice.state_id)),
            func.avg(MandiPrice.min_price),
            func.avg(MandiPrice.max_price),
            func.avg(MandiPrice.modal_price),
            func.avg(MandiPrice.arrival_qty),
        )
        .join(Commodity, Commodity.id == MandiPrice.commodity_id)
        .where(*conditions)
        .group_by(MandiPrice.commodity_id, Commodity.name)
        .order_by(func.count(MandiPrice.id).desc())
        .limit(12)
    ).all()
    popular_commodities = [
        {
            "commodity_id": row[0],
            "commodity_name": row[1],
            "daily_records": int(row[2] or 0),
            "mandis": int(row[3] or 0),
            "states": int(row[4] or 0),
            "avg_min_price": num(row[5]),
            "avg_max_price": num(row[6]),
            "avg_modal_price": num(row[7]),
            "avg_arrival_qty": num(row[8]),
        }
        for row in commodity_rows
    ]
    gainers, losers = _movements(db, scope)
    anomaly_conditions = []
    if scope and scope.get("state_id"):
        anomaly_conditions.append(AnomalyAlert.state_id == scope["state_id"])
    if scope and scope.get("mandi_id"):
        anomaly_conditions.append(AnomalyAlert.mandi_id == scope["mandi_id"])
    open_count = db.scalar(
        select(func.count(AnomalyAlert.id)).where(
            *anomaly_conditions, AnomalyAlert.status == "open"
        )
    ) or 0
    high_count = db.scalar(
        select(func.count(AnomalyAlert.id)).where(
            *anomaly_conditions,
            AnomalyAlert.status == "open",
            AnomalyAlert.severity == "high",
        )
    ) or 0
    sources = _source_payloads(db)
    last_updated = db.scalar(select(func.max(MandiPrice.last_updated_at)).where(*conditions))
    return {
        "generated_at": now.isoformat(),
        "reporting_period": {
            "latest_market_date": latest.isoformat() if latest else None,
            "record_type": "daily_reported",
            "label": "Latest daily-reported market date",
            "last_synchronized_at": iso(last_updated),
        },
        "counts": {
            "states_and_uts_represented": int(aggregate[1] or 0),
            "states_represented": max(0, int(aggregate[1] or 0) - int(uts)),
            "uts_represented": int(uts),
            "districts_reporting": int(aggregate[2] or 0),
            "mandis_reporting": mandis_reporting,
            "mandis_in_master": int(master_mandis),
            "commodities_reporting": int(aggregate[4] or 0),
            "daily_price_records": int(aggregate[0] or 0),
            "reporting_coverage_pct": coverage,
            "avg_modal_price": num(aggregate[5]),
            "avg_min_price": num(aggregate[6]),
            "avg_max_price": num(aggregate[7]),
            "open_anomaly_signals": int(open_count),
            "high_severity_open_signals": int(high_count),
        },
        "coverage_definition": (
            "Reporting mandis with at least one valid daily-reported record on the latest market date "
            "divided by active mandis in the selected master scope. It is not an official census of "
            "all physical markets in India."
        ),
        "state_statistics": state_stats,
        "popular_commodities": popular_commodities,
        "top_gainers": gainers,
        "top_losers": losers,
        "data_sources": sources,
        "arrival_note": (
            "The verified OGD current-daily-price resource does not carry arrival quantities; "
            "arrival fields remain NULL and are not represented as zero."
        ),
        "data_note": "All figures are computed from stored database records for the stated reporting period.",
    }


def build_state_analytics(db: Session, state_id: int) -> dict[str, Any]:
    state = db.get(State, state_id)
    if not state:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="State not found.")
    latest = _latest_date(db, {"state_id": state_id})
    latest_conditions = [
        MandiPrice.record_type == "daily_reported",
        MandiPrice.state_id == state_id,
        MandiPrice.modal_price.is_not(None),
    ]
    if latest:
        latest_conditions.append(MandiPrice.market_date == latest)
    districts_rows = db.execute(
        select(
            MandiPrice.district_id,
            District.name,
            func.count(MandiPrice.id),
            func.count(func.distinct(MandiPrice.mandi_id)),
            func.count(func.distinct(MandiPrice.commodity_id)),
            func.avg(MandiPrice.modal_price),
        )
        .join(District, District.id == MandiPrice.district_id)
        .where(*latest_conditions)
        .group_by(MandiPrice.district_id, District.name)
        .order_by(func.count(MandiPrice.id).desc())
    ).all()
    district_stats = [
        {
            "district_id": row[0],
            "district_name": row[1],
            "daily_records": int(row[2] or 0),
            "reporting_mandis": int(row[3] or 0),
            "commodities": int(row[4] or 0),
            "avg_modal_price": num(row[5]),
        }
        for row in districts_rows
    ]
    commodity_rows = db.execute(
        select(
            MandiPrice.commodity_id,
            Commodity.name,
            func.count(MandiPrice.id),
            func.count(func.distinct(MandiPrice.mandi_id)),
            func.avg(MandiPrice.min_price),
            func.avg(MandiPrice.max_price),
            func.avg(MandiPrice.modal_price),
        )
        .join(Commodity, Commodity.id == MandiPrice.commodity_id)
        .where(*latest_conditions)
        .group_by(MandiPrice.commodity_id, Commodity.name)
        .order_by(func.count(MandiPrice.id).desc())
        .limit(20)
    ).all()
    commodities = [
        {
            "commodity_id": row[0],
            "commodity_name": row[1],
            "daily_records": int(row[2] or 0),
            "reporting_mandis": int(row[3] or 0),
            "avg_min_price": num(row[4]),
            "avg_max_price": num(row[5]),
            "avg_modal_price": num(row[6]),
        }
        for row in commodity_rows
    ]
    # Missing current reports among mandis that reported at least once in the recent 30-day history window.
    history_conditions = [
        PriceHistory.state_id == state_id,
        PriceHistory.modal_price.is_not(None),
    ]
    if latest:
        history_conditions.append(PriceHistory.market_date >= latest - timedelta(days=29))
        history_conditions.append(PriceHistory.market_date <= latest)
    recent = db.execute(
        select(
            PriceHistory.mandi_id,
            Mandi.name,
            Mandi.district_id,
            func.max(PriceHistory.market_date).label("last_date"),
            func.count(func.distinct(PriceHistory.market_date)).label("days"),
        )
        .join(Mandi, Mandi.id == PriceHistory.mandi_id)
        .where(*history_conditions)
        .group_by(PriceHistory.mandi_id, Mandi.name, Mandi.district_id)
        .order_by(func.max(PriceHistory.market_date).desc())
    ).all()
    reported_today = {
        row[0]
        for row in db.execute(
            select(func.distinct(MandiPrice.mandi_id)).where(*latest_conditions)
        ).all()
    }
    missing = [
        {
            "mandi_id": row[0],
            "mandi_name": row[1],
            "district_id": row[2],
            "last_reported_date": row[3].isoformat(),
            "reporting_days_in_window": int(row[4]),
        }
        for row in recent
        if row[0] not in reported_today
    ][:25]
    history_date_count = db.scalar(
        select(func.count(func.distinct(PriceHistory.market_date))).where(
            PriceHistory.state_id == state_id,
            PriceHistory.modal_price.is_not(None),
            *(
                [
                    PriceHistory.market_date >= latest - timedelta(days=29),
                    PriceHistory.market_date <= latest,
                ]
                if latest
                else []
            ),
        )
    ) or 0
    gainers, losers = _movements(db, {"state_id": state_id})
    total_mandis = db.scalar(
        select(func.count(Mandi.id)).where(Mandi.state_id == state_id, Mandi.is_active.is_(True))
    ) or 0
    open_anomalies = db.scalar(
        select(func.count(AnomalyAlert.id)).where(
            AnomalyAlert.state_id == state_id, AnomalyAlert.status == "open"
        )
    ) or 0
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "state": {"id": state.id, "name": state.name, "is_ut": state.is_ut},
        "reporting_period": {"latest_market_date": latest.isoformat() if latest else None},
        "summary": {
            "daily_records": sum(d["daily_records"] for d in district_stats),
            "reporting_mandis": int(
                db.scalar(
                    select(func.count(func.distinct(MandiPrice.mandi_id))).where(*latest_conditions)
                )
                or 0
            ),
            "mandis_in_master": int(total_mandis),
            "reporting_districts": len(district_stats),
            "open_anomaly_signals": int(open_anomalies),
            "open_high_severity_signals": int(
                db.scalar(
                    select(func.count(AnomalyAlert.id)).where(
                        AnomalyAlert.state_id == state_id,
                        AnomalyAlert.status == "open",
                        AnomalyAlert.severity == "high",
                    )
                )
                or 0
            ),
        },
        "districts": district_stats,
        "commodities": commodities,
        "top_gainers": gainers,
        "top_losers": losers,
        "reporting_frequency": {
            "window_days": 30,
            "distinct_reporting_dates_in_window": int(history_date_count),
            "days_without_any_report": max(0, 30 - int(history_date_count)),
            "note": "Based on price_history observations within the 30 days ending on the latest reporting date.",
        },
        "missing_current_reports": {
            "count": len(missing),
            "definition": (
                "Mandis with at least one stored observation in the recent 30-day window but no valid "
                "daily-reported price on the latest state reporting date. Not all master mandis are "
                "expected to report every commodity every day."
            ),
            "items": missing,
        },
    }


def build_commodity_analytics(
    db: Session,
    commodity_id: int,
    *,
    state_id: int | None = None,
    days: int = 90,
) -> dict[str, Any]:
    commodity = db.get(Commodity, commodity_id)
    if not commodity:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Commodity not found.")
    scope = {"state_id": state_id, "district_id": None, "mandi_id": None}
    conditions = [
        PriceHistory.commodity_id == commodity_id,
        PriceHistory.modal_price.is_not(None),
    ] + scope_conditions(PriceHistory, scope)
    end = db.scalar(select(func.max(PriceHistory.market_date)).where(*conditions))
    series = []
    stats: dict[str, Any] = {
        "volatility_pct": None,
        "min_modal": None,
        "max_modal": None,
        "avg_modal": None,
        "average_daily_price_range": None,
    }
    if end:
        start = end - timedelta(days=days - 1)
        rows = db.scalars(
            select(PriceHistory)
            .where(*conditions, PriceHistory.market_date >= start, PriceHistory.market_date <= end)
            .order_by(PriceHistory.market_date)
        ).all()
        buckets: dict[date, dict[str, list[float]]] = defaultdict(
            lambda: {"modal": [], "min": [], "max": [], "mid": []}
        )
        for row in rows:
            b = buckets[row.market_date]
            if row.modal_price is not None:
                b["modal"].append(float(row.modal_price))
            if row.min_price is not None:
                b["min"].append(float(row.min_price))
            if row.max_price is not None:
                b["max"].append(float(row.max_price))
            if row.min_price is not None and row.max_price is not None:
                b["mid"].append((float(row.min_price) + float(row.max_price)) / 2)
            elif row.modal_price is not None:
                b["mid"].append(float(row.modal_price))
        for d in sorted(buckets):
            b = buckets[d]
            series.append(
                {
                    "date": d.isoformat(),
                    "min_price": round(sum(b["min"]) / len(b["min"]), 2) if b["min"] else None,
                    "max_price": round(sum(b["max"]) / len(b["max"]), 2) if b["max"] else None,
                    "modal_price": round(sum(b["modal"]) / len(b["modal"]), 2) if b["modal"] else None,
                    "avg_price": round(sum(b["mid"]) / len(b["mid"]), 2) if b["mid"] else None,
                    "observation_count": len(b["modal"]),
                }
            )
        modal_values = [p["modal_price"] for p in series if p["modal_price"] is not None]
        if modal_values:
            mean_modal = statistics.mean(modal_values)
            stats.update(
                {
                    "min_modal": min(modal_values),
                    "max_modal": max(modal_values),
                    "avg_modal": round(mean_modal, 2),
                    "volatility_pct": round(
                        statistics.pstdev(modal_values) / mean_modal * 100, 2
                    )
                    if len(modal_values) > 1 and mean_modal
                    else None,
                }
            )
        ranges = [p["max_price"] - p["min_price"] for p in series if p["max_price"] is not None and p["min_price"] is not None]
        if ranges:
            stats["average_daily_price_range"] = round(statistics.mean(ranges), 2)
    latest_rows = db.execute(
        select(
            MandiPrice.mandi_id,
            Mandi.name,
            District.name,
            State.name,
            MandiPrice.modal_price,
            MandiPrice.min_price,
            MandiPrice.max_price,
            MandiPrice.market_date,
        )
        .join(Mandi, Mandi.id == MandiPrice.mandi_id)
        .join(District, District.id == MandiPrice.district_id)
        .join(State, State.id == MandiPrice.state_id)
        .where(
            MandiPrice.commodity_id == commodity_id,
            MandiPrice.record_type == "daily_reported",
        )
        .order_by(MandiPrice.market_date.desc(), MandiPrice.modal_price.desc().nullslast())
    ).all()
    latest_date = latest_rows[0][7] if latest_rows else None
    chosen = {}
    for row in latest_rows:
        if row[0] not in chosen:
            chosen[row[0]] = row
    top_markets = [
        {
            "mandi_id": row[0],
            "mandi_name": row[1],
            "district_name": row[2],
            "state_name": row[3],
            "modal_price": num(row[4]),
            "min_price": num(row[5]),
            "max_price": num(row[6]),
            "market_date": row[7].isoformat(),
        }
        for row in sorted(chosen.values(), key=lambda r: -(float(r[4] or 0)))[:10]
    ]
    gainers, losers = _movements(db, scope)
    return {
        "commodity": {"id": commodity.id, "name": commodity.name, "group": commodity.commodity_group},
        "state_id": state_id,
        "days": days,
        "range_start": (end - timedelta(days=days - 1)).isoformat() if end else None,
        "range_end": end.isoformat() if end else None,
        "latest_daily_date": latest_date.isoformat() if latest_date else None,
        "series": series,
        "statistics": stats,
        "top_markets": top_markets,
        "movements": {
            "gainers": [g for g in gainers if g["commodity_id"] == commodity_id],
            "losers": [l for l in losers if l["commodity_id"] == commodity_id],
        },
        "availability": {
            "days_with_data": len(series),
            "days_in_window": days,
            "coverage_pct": round(len(series) / days * 100, 1),
            "mandis_with_daily_reports_on_latest_date": len(chosen),
            "arrival_data_available": False,
        },
        "trend_estimate": {
            "available": False,
            "reason": (
                "No forecasting model is enabled in this MVP; forecast training requires sufficient "
                "verified history and an evaluation window. Actual reported prices are shown only."
            ),
        },
    }

