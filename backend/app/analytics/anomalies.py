from __future__ import annotations

from collections import defaultdict
from datetime import date
import logging
import math
import statistics
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import AnomalyAlert, Commodity, Mandi, MandiPrice, PriceHistory, State


logger = logging.getLogger("bmc.anomalies")


def _modified_z(values: list[float], median: float) -> tuple[list[float], float, float]:
    deviations = [abs(value - median) for value in values]
    mad = statistics.median(deviations)
    scale = mad
    if mad == 0:
        mean_ad = sum(deviations) / len(deviations)
        scale = 1.2533 * mean_ad  # normal-consistent fallback when MAD is zero
    if scale == 0:
        return [0.0 for _ in values], mad, scale
    return [0.6745 * (value - median) / scale for value in values], mad, scale


def _cross_market_candidates(db: Session) -> tuple[list[dict[str, Any]], date | None]:
    settings = get_settings()
    latest_date = db.scalar(
        select(func.max(MandiPrice.market_date)).where(
            MandiPrice.record_type == "daily_reported"
        )
    )
    if not latest_date:
        return [], None
    rows = db.execute(
        select(
            MandiPrice.commodity_id,
            MandiPrice.state_id,
            MandiPrice.mandi_id,
            func.avg(MandiPrice.modal_price).label("avg_modal"),
            func.count(MandiPrice.id).label("observations"),
        )
        .where(
            MandiPrice.market_date == latest_date,
            MandiPrice.record_type == "daily_reported",
            MandiPrice.modal_price.is_not(None),
        )
        .group_by(MandiPrice.commodity_id, MandiPrice.state_id, MandiPrice.mandi_id)
    ).all()
    groups: dict[tuple[int, int], list[tuple[int, float, int]]] = defaultdict(list)
    for commodity_id, state_id, mandi_id, avg_modal, observations in rows:
        if avg_modal is not None:
            groups[(commodity_id, state_id)].append(
                (mandi_id, float(avg_modal), int(observations))
            )
    commodity_names = dict(db.execute(select(Commodity.id, Commodity.name)).all())
    state_names = dict(db.execute(select(State.id, State.name)).all())
    candidates: list[dict[str, Any]] = []
    for (commodity_id, state_id), items in groups.items():
        if len(items) < settings.anomaly_min_observations:
            continue
        values = [item[1] for item in items]
        median = statistics.median(values)
        zscores, mad, scale = _modified_z(values, median)
        for (mandi_id, value, observations), zscore in zip(items, zscores):
            if abs(zscore) <= settings.anomaly_z_threshold:
                continue
            gap_pct = ((value - median) / median * 100) if median else 0.0
            candidates.append(
                {
                    "alert_type": "cross_market_dispersion",
                    "severity": "high" if abs(zscore) >= settings.anomaly_z_threshold * 1.5 else "medium",
                    "mandi_id": mandi_id,
                    "commodity_id": commodity_id,
                    "state_id": state_id,
                    "market_date": latest_date,
                    "title": (
                        f"Unusual modal-price gap for {commodity_names.get(commodity_id, 'commodity')} "
                        f"in {state_names.get(state_id, 'state')}"
                    ),
                    "explanation": (
                        f"{commodity_names.get(commodity_id, 'Commodity')} at this mandi was reported at "
                        f"Rs {value:,.0f}/quintal, {gap_pct:+.1f}% from the state median of "
                        f"Rs {median:,.0f} across {len(items)} reporting mandis on {latest_date.isoformat()}. "
                        "This is a statistical review signal, not a finding or allegation of wrongdoing."
                    ),
                    "metrics": {
                        "mandi_modal_avg": round(value, 2),
                        "state_median": round(median, 2),
                        "mad": round(mad, 2),
                        "robust_scale": round(scale, 2),
                        "modified_z_score": round(zscore, 2),
                        "gap_from_median_pct": round(gap_pct, 2),
                        "group_mandi_count": len(items),
                        "observations_at_mandi": observations,
                        "threshold": settings.anomaly_z_threshold,
                        "method": "modified z-score using median absolute deviation",
                    },
                    "_score": abs(zscore),
                }
            )
    return candidates, latest_date


def _day_change_candidates(db: Session) -> list[dict[str, Any]]:
    settings = get_settings()
    rows = db.execute(
        select(
            PriceHistory.mandi_id,
            PriceHistory.commodity_id,
            PriceHistory.state_id,
            PriceHistory.market_date,
            func.avg(PriceHistory.modal_price).label("modal"),
        )
        .where(
            PriceHistory.modal_price.is_not(None),
            PriceHistory.record_type.in_(("daily_reported", "weekly_modal_history")),
        )
        .group_by(
            PriceHistory.mandi_id,
            PriceHistory.commodity_id,
            PriceHistory.state_id,
            PriceHistory.market_date,
        )
        .order_by(PriceHistory.mandi_id, PriceHistory.commodity_id, PriceHistory.market_date)
    ).all()
    series: dict[tuple[int, int], list[tuple[date, int, float]]] = defaultdict(list)
    for mandi_id, commodity_id, state_id, market_date, modal in rows:
        series[(mandi_id, commodity_id)].append((market_date, state_id, float(modal)))
    commodity_names = dict(db.execute(select(Commodity.id, Commodity.name)).all())
    candidates: list[dict[str, Any]] = []
    for (mandi_id, commodity_id), points in series.items():
        points.sort(key=lambda x: x[0])
        if len(points) < settings.anomaly_min_history + 1:
            continue
        prices = [p[2] for p in points]
        if prices[-2] <= 0:
            continue
        changes = [
            ((prices[i] - prices[i - 1]) / prices[i - 1] * 100.0)
            for i in range(1, len(prices))
            if prices[i - 1] > 0
        ]
        latest_change = changes[-1]
        if len(changes) < 2:
            continue
        baseline = changes[:-1]
        mean_change = statistics.mean(baseline)
        std_change = statistics.stdev(baseline) if len(baseline) > 1 else 0.0
        zscore = (latest_change - mean_change) / std_change if std_change > 0 else 0.0
        if abs(latest_change) < settings.anomaly_day_change_pct and abs(zscore) <= settings.anomaly_z_threshold:
            continue
        latest_date, state_id, latest_price = points[-1]
        candidates.append(
            {
                "alert_type": "day_over_day_change",
                "severity": "high" if abs(latest_change) >= settings.anomaly_day_change_pct * 1.5 else "medium",
                "mandi_id": mandi_id,
                "commodity_id": commodity_id,
                "state_id": state_id,
                "market_date": latest_date,
                "title": (
                    f"{abs(latest_change):.0f}% {'increase' if latest_change > 0 else 'decrease'} "
                    f"in {commodity_names.get(commodity_id, 'commodity')} modal price"
                ),
                "explanation": (
                    f"Average reported modal price moved from Rs {prices[-2]:,.0f} to "
                    f"Rs {latest_price:,.0f}/quintal between the last two reported dates "
                    f"({points[-2][0].isoformat()} to {latest_date.isoformat()}), a "
                    f"{latest_change:+.1f}% change against a trailing average change of "
                    f"{mean_change:+.1f}% (std dev {std_change:.1f} points). Verify source and local "
                    "market conditions. This is not an allegation of fraud."
                ),
                "metrics": {
                    "previous_date": points[-2][0].isoformat(),
                    "latest_date": latest_date.isoformat(),
                    "previous_avg_modal": round(prices[-2], 2),
                    "latest_avg_modal": round(latest_price, 2),
                    "latest_change_pct": round(latest_change, 2),
                    "trailing_mean_change_pct": round(mean_change, 2),
                    "trailing_std_change_pct": round(std_change, 2),
                    "z_score": round(zscore, 2),
                    "history_points": len(points),
                    "pct_threshold": settings.anomaly_day_change_pct,
                    "z_threshold": settings.anomaly_z_threshold,
                },
                "_score": max(abs(zscore), abs(latest_change) / 10.0),
            }
        )
    return candidates


def detect_and_store_anomalies(db: Session, limit: int = 60) -> int:
    """Run transparent, review-only statistical screens and upsert alerts.

    No alert is a determination of fraud. Thresholds are configurable through
    ANOMALY_Z_THRESHOLD, ANOMALY_MIN_OBSERVATIONS, ANOMALY_MIN_HISTORY and
    ANOMALY_DAY_CHANGE_PCT.
    """

    candidates: list[dict[str, Any]] = []
    try:
        cross, _ = _cross_market_candidates(db)
        candidates.extend(cross)
        candidates.extend(_day_change_candidates(db))
    except Exception:
        logger.exception("Anomaly candidate generation failed")
        db.rollback()
        return 0
    candidates.sort(key=lambda item: item["_score"], reverse=True)
    candidates = candidates[:limit]
    stored = 0
    for cand in candidates:
        metrics = cand.pop("_score", None)
        existing = db.scalar(
            select(AnomalyAlert).where(
                AnomalyAlert.mandi_id == cand["mandi_id"],
                AnomalyAlert.commodity_id == cand["commodity_id"],
                AnomalyAlert.market_date == cand["market_date"],
                AnomalyAlert.alert_type == cand["alert_type"],
            )
        )
        if existing:
            if existing.status == "open":
                for field in ("severity", "title", "explanation", "metrics"):
                    setattr(existing, field, cand[field])
        else:
            db.add(AnomalyAlert(**cand))
        stored += 1
    db.commit()
    return stored

