from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.analytics.anomalies import detect_and_store_anomalies
from app.api.deps import get_optional_user, require_admin, require_full_admin, scope_for
from app.api.serializers import iso, num
from app.core.database import get_db
from app.models import (
    AdministrativeAction,
    AnomalyAlert,
    Commodity,
    District,
    Mandi,
    MandiPrice,
    PriceHistory,
    State,
    User,
)
from app.schemas.requests import AnomalyReview
from app.services.analytics_service import (
    build_commodity_analytics,
    build_overview,
    build_state_analytics,
)


router = APIRouter(prefix="/analytics", tags=["Analytics"])


def _anomaly_payload(db: Session, alert: AnomalyAlert) -> dict:
    mandi = db.get(Mandi, alert.mandi_id) if alert.mandi_id else None
    commodity = db.get(Commodity, alert.commodity_id) if alert.commodity_id else None
    state = db.get(State, alert.state_id) if alert.state_id else None
    return {
        "id": alert.id,
        "alert_type": alert.alert_type,
        "severity": alert.severity,
        "status": alert.status,
        "title": alert.title,
        "explanation": alert.explanation,
        "metrics": alert.metrics or {},
        "market_date": alert.market_date.isoformat(),
        "mandi_id": alert.mandi_id,
        "mandi_name": mandi.name if mandi else None,
        "district_id": mandi.district_id if mandi else None,
        "commodity_id": alert.commodity_id,
        "commodity_name": commodity.name if commodity else None,
        "state_id": alert.state_id,
        "state_name": state.name if state else None,
        "created_at": iso(alert.created_at),
        "reviewed_at": iso(alert.reviewed_at),
        "review_note": alert.review_note,
        "disclaimer": "Statistical signal for administrative review only; not a finding of fraud or wrongdoing.",
    }


@router.get("/overview")
def analytics_overview(
    state_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
):
    scope = {"state_id": state_id, "district_id": None, "mandi_id": None} if state_id else None
    return build_overview(db, scope)


@router.get("/state")
def analytics_state(state_id: int = Query(gt=0), db: Session = Depends(get_db)):
    return build_state_analytics(db, state_id)


@router.get("/commodity")
def analytics_commodity(
    commodity_id: int = Query(gt=0),
    state_id: int | None = Query(default=None, gt=0),
    days: int = Query(default=90, ge=7, le=365),
    db: Session = Depends(get_db),
):
    return build_commodity_analytics(db, commodity_id, state_id=state_id, days=days)


@router.get("/anomalies")
def analytics_anomalies(
    status: str | None = Query(default=None, pattern="^(open|reviewed|dismissed)$"),
    severity: str | None = Query(default=None, pattern="^(low|medium|high)$"),
    alert_type: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    scope = scope_for(user)
    stmt = select(AnomalyAlert)
    count_stmt = select(func.count(AnomalyAlert.id))
    conditions = []
    if status:
        conditions.append(AnomalyAlert.status == status)
    if severity:
        conditions.append(AnomalyAlert.severity == severity)
    if alert_type:
        conditions.append(AnomalyAlert.alert_type == alert_type)
    if scope.get("state_id"):
        conditions.append(AnomalyAlert.state_id == scope["state_id"])
    if scope.get("district_id") or scope.get("mandi_id"):
        stmt = stmt.join(Mandi, Mandi.id == AnomalyAlert.mandi_id)
        count_stmt = count_stmt.join(Mandi, Mandi.id == AnomalyAlert.mandi_id)
        if scope.get("district_id"):
            conditions.append(Mandi.district_id == scope["district_id"])
        if scope.get("mandi_id"):
            conditions.append(Mandi.id == scope["mandi_id"])
    total = db.scalar(count_stmt.where(*conditions)) or 0
    rows = db.scalars(
        stmt.where(*conditions)
        .order_by(
            AnomalyAlert.status.asc(),
            AnomalyAlert.severity.desc(),
            AnomalyAlert.market_date.desc(),
            AnomalyAlert.id.desc(),
        )
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "items": [_anomaly_payload(db, alert) for alert in rows],
        "total": int(total),
        "limit": limit,
        "offset": offset,
        "method_note": (
            "Screens use configurable robust modified z-scores across reporting mandis on the same date "
            "and day-over-day change checks against trailing mean and standard deviation. Results "
            "require human review and are never automatically classified as fraud."
        ),
    }


@router.post("/anomalies/run")
def run_anomaly_analysis(
    user: User = Depends(require_full_admin), db: Session = Depends(get_db)
):
    stored = detect_and_store_anomalies(db)
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="anomaly_analysis_run",
            entity_type="anomaly_analysis",
            entity_id="national",
            summary=f"Ran statistical anomaly screening; {stored} review signals stored or refreshed.",
            after_data={"signals_stored_or_refreshed": stored},
        )
    )
    db.commit()
    return {"signals_stored_or_refreshed": stored, "message": "Anomaly screening completed."}


@router.patch("/anomalies/{anomaly_id}")
def review_anomaly(
    anomaly_id: int,
    payload: AnomalyReview,
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    alert = db.get(AnomalyAlert, anomaly_id)
    if not alert:
        raise HTTPException(status_code=404, detail="Anomaly signal not found.")
    scope = scope_for(user)
    mandi = db.get(Mandi, alert.mandi_id) if alert.mandi_id else None
    if scope.get("state_id") and alert.state_id != scope["state_id"]:
        raise HTTPException(status_code=403, detail="This signal is outside your assigned scope.")
    if scope.get("district_id") and (not mandi or mandi.district_id != scope["district_id"]):
        raise HTTPException(status_code=403, detail="This signal is outside your assigned scope.")
    if scope.get("mandi_id") and alert.mandi_id != scope["mandi_id"]:
        raise HTTPException(status_code=403, detail="This signal is outside your assigned scope.")
    before = {"status": alert.status, "review_note": alert.review_note}
    alert.status = payload.status
    alert.review_note = payload.note or None
    alert.reviewed_by = user.id
    alert.reviewed_at = datetime.now(timezone.utc)
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="anomaly_signal_reviewed",
            entity_type="anomaly_alert",
            entity_id=str(alert.id),
            summary=f"Marked anomaly signal #{alert.id} as {payload.status}.",
            before_data=before,
            after_data={"status": alert.status, "review_note": alert.review_note},
            reason=payload.note or None,
        )
    )
    db.commit()
    db.refresh(alert)
    return _anomaly_payload(db, alert)


@router.get("/intelligence")
def market_intelligence(
    state_id: int | None = Query(default=None, gt=0),
    commodity_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
):
    """Explainable market intelligence strictly derived from stored database records."""
    scope = {"state_id": state_id, "district_id": None, "mandi_id": None} if state_id else None
    overview = build_overview(db, scope)
    latest_date_str = overview["reporting_period"]["latest_market_date"]

    top_markets_stmt = (
        select(
            MandiPrice.mandi_id,
            Mandi.name.label("mandi_name"),
            District.name.label("district_name"),
            State.name.label("state_name"),
            Commodity.name.label("commodity_name"),
            MandiPrice.modal_price,
            MandiPrice.min_price,
            MandiPrice.max_price,
            MandiPrice.arrival_qty,
            MandiPrice.market_date,
        )
        .join(Mandi, Mandi.id == MandiPrice.mandi_id)
        .join(District, District.id == MandiPrice.district_id)
        .join(State, State.id == MandiPrice.state_id)
        .join(Commodity, Commodity.id == MandiPrice.commodity_id)
        .where(MandiPrice.record_type == "daily_reported", MandiPrice.modal_price.is_not(None))
    )
    if state_id:
        top_markets_stmt = top_markets_stmt.where(MandiPrice.state_id == state_id)
    if commodity_id:
        top_markets_stmt = top_markets_stmt.where(MandiPrice.commodity_id == commodity_id)
    if latest_date_str:
        from datetime import date as _date

        top_markets_stmt = top_markets_stmt.where(
            MandiPrice.market_date == _date.fromisoformat(latest_date_str)
        )

    top_markets = [
        {
            "mandi_id": r.mandi_id,
            "mandi_name": r.mandi_name,
            "district_name": r.district_name,
            "state_name": r.state_name,
            "commodity_name": r.commodity_name,
            "modal_price": num(r.modal_price),
            "min_price": num(r.min_price),
            "max_price": num(r.max_price),
            "arrival_qty": num(r.arrival_qty),
            "market_date": r.market_date.isoformat(),
        }
        for r in db.execute(
            top_markets_stmt.order_by(MandiPrice.modal_price.desc()).limit(10)
        ).all()
    ]

    # Historical volatility by commodity (using stored PriceHistory observations)
    hist_stmt = (
        select(
            PriceHistory.commodity_id,
            Commodity.name.label("commodity_name"),
            func.count(PriceHistory.id).label("obs"),
            func.avg(PriceHistory.modal_price).label("avg_p"),
            func.min(PriceHistory.modal_price).label("min_p"),
            func.max(PriceHistory.modal_price).label("max_p"),
            func.stddev_pop(PriceHistory.modal_price).label("std_p"),
        )
        .join(Commodity, Commodity.id == PriceHistory.commodity_id)
        .where(PriceHistory.modal_price.is_not(None))
        .group_by(PriceHistory.commodity_id, Commodity.name)
        .having(func.count(PriceHistory.id) >= 3)
        .order_by(func.count(PriceHistory.id).desc())
        .limit(12)
    )
    if state_id:
        hist_stmt = hist_stmt.where(PriceHistory.state_id == state_id)
    if commodity_id:
        hist_stmt = hist_stmt.where(PriceHistory.commodity_id == commodity_id)

    volatility = []
    for r in db.execute(hist_stmt).all():
        avg_val = num(r.avg_p)
        std_val = num(r.std_p)
        cv_pct = round((std_val / avg_val) * 100, 1) if avg_val and std_val else None
        volatility.append(
            {
                "commodity_id": r.commodity_id,
                "commodity_name": r.commodity_name,
                "observations": int(r.obs),
                "avg_modal_price": avg_val,
                "min_modal_price": num(r.min_p),
                "max_modal_price": num(r.max_p),
                "volatility_pct": cv_pct,
            }
        )

    arrival_rows = [
        {
            "mandi_name": r.mandi_name,
            "commodity_name": r.commodity_name,
            "arrival_qty": num(r.arrival_qty),
            "modal_price": num(r.modal_price),
            "market_date": r.market_date.isoformat(),
        }
        for r in db.execute(
            top_markets_stmt.where(MandiPrice.arrival_qty.is_not(None))
            .order_by(MandiPrice.arrival_qty.desc())
            .limit(10)
        ).all()
    ]

    return {
        "latest_market_date": latest_date_str,
        "counts": overview["counts"],
        "highest_modal_markets": top_markets,
        "top_gainers": overview["top_gainers"],
        "top_losers": overview["top_losers"],
        "historical_volatility": volatility,
        "arrival_price_observations": arrival_rows,
        "methodology_note": (
            "All insights are computed directly from stored daily-reported market records. "
            "No AI-fabricated forecasts or external live feeds are used."
        ),
    }
