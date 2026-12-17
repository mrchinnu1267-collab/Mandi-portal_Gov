from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.serializers import (
    LANGUAGE_CODES,
    alert_payload,
    favorite_payload,
    iso,
    notification_payload,
    num,
    user_payload,
)
from app.core.database import get_db
from app.models import (
    Commodity,
    District,
    FarmerFavorite,
    Mandi,
    Notification,
    PriceAlert,
    SavedComparison,
    SellingEstimate,
    State,
    User,
)
from app.schemas import (
    FavoriteCreate,
    PriceAlertCreate,
    PriceAlertUpdate,
    ProfileUpdate,
)
from app.schemas.requests import SavedComparisonCreate
from app.services.alert_service import evaluate_alerts


router = APIRouter(prefix="/farmer", tags=["Farmer"])


def _profile_response(db: Session, user: User) -> dict:
    favorites = db.scalars(
        select(FarmerFavorite).where(FarmerFavorite.user_id == user.id).order_by(FarmerFavorite.id)
    ).all()
    payload = user_payload(db, user)
    payload["favorites"] = [favorite_payload(db, fav) for fav in favorites]
    payload["favorite_commodity_ids"] = [f.entity_id for f in favorites if f.entity_type == "commodity"]
    payload["favorite_mandi_ids"] = [f.entity_id for f in favorites if f.entity_type == "mandi"]
    return payload


@router.get("/profile")
def get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _profile_response(db, user)


@router.patch("/profile")
def update_profile(
    payload: ProfileUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = user.profile
    if not profile:
        raise HTTPException(status_code=500, detail="Your profile is not available.")
    data = payload.model_dump(exclude_unset=True)
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.preferred_language is not None:
        if payload.preferred_language not in LANGUAGE_CODES:
            raise HTTPException(status_code=422, detail="Selected language is not supported.")
        profile.preferred_language = payload.preferred_language
    if payload.village is not None:
        profile.village = payload.village.strip() or None
    if "notification_preferences" in data and payload.notification_preferences is not None:
        prefs = payload.notification_preferences
        clean_prefs = {
            "in_app": bool(prefs.get("in_app", True)),
            "email": bool(prefs.get("email", False)),
        }
        profile.notification_preferences = clean_prefs
    location_fields = {"state_id", "district_id", "mandi_id"}
    if location_fields & set(data.keys()):
        if user.role.name not in ("farmer", "public_user"):
            raise HTTPException(
                status_code=403,
                detail="Your administrative jurisdiction is assigned by the platform and cannot be changed here.",
            )
        state_id = data.get("state_id", profile.state_id)
        district_id = data.get("district_id", profile.district_id)
        mandi_id = data.get("mandi_id", profile.mandi_id)
        if "state_id" in data and data["state_id"] is None:
            state_id = district_id = mandi_id = None
        if mandi_id is not None:
            mandi = db.get(Mandi, mandi_id)
            if not mandi:
                raise HTTPException(status_code=404, detail="Selected mandi was not found.")
            if "state_id" in data and state_id not in (None, mandi.state_id):
                raise HTTPException(status_code=422, detail="Selected mandi does not belong to that state.")
            if "district_id" in data and district_id not in (None, mandi.district_id):
                raise HTTPException(status_code=422, detail="Selected mandi does not belong to that district.")
            state_id, district_id = mandi.state_id, mandi.district_id
        elif district_id is not None:
            district = db.get(District, district_id)
            if not district:
                raise HTTPException(status_code=404, detail="Selected district was not found.")
            if "state_id" in data and state_id not in (None, district.state_id):
                raise HTTPException(status_code=422, detail="Selected district does not belong to that state.")
            state_id = district.state_id
        if state_id is not None and not db.get(State, state_id):
            raise HTTPException(status_code=404, detail="Selected state was not found.")
        profile.state_id = state_id
        profile.district_id = district_id
        profile.mandi_id = mandi_id
    db.commit()
    db.refresh(user)
    return _profile_response(db, user)


@router.get("/favorites")
def get_favorites(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    favorites = db.scalars(
        select(FarmerFavorite).where(FarmerFavorite.user_id == user.id).order_by(FarmerFavorite.id)
    ).all()
    items = [favorite_payload(db, fav) for fav in favorites]
    return {
        "items": items,
        "commodities": [i for i in items if i["entity_type"] == "commodity"],
        "mandis": [i for i in items if i["entity_type"] == "mandi"],
    }


@router.post("/favorites", status_code=201)
def add_favorite(
    payload: FavoriteCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    model = Commodity if payload.entity_type == "commodity" else Mandi
    if not db.get(model, payload.entity_id):
        raise HTTPException(status_code=404, detail=f"Selected {payload.entity_type} was not found.")
    existing = db.scalar(
        select(FarmerFavorite).where(
            FarmerFavorite.user_id == user.id,
            FarmerFavorite.entity_type == payload.entity_type,
            FarmerFavorite.entity_id == payload.entity_id,
        )
    )
    if existing:
        return {"status": "exists", "favorite": favorite_payload(db, existing)}
    favorite = FarmerFavorite(
        user_id=user.id, entity_type=payload.entity_type, entity_id=payload.entity_id
    )
    db.add(favorite)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(
            select(FarmerFavorite).where(
                FarmerFavorite.user_id == user.id,
                FarmerFavorite.entity_type == payload.entity_type,
                FarmerFavorite.entity_id == payload.entity_id,
            )
        )
        return {"status": "exists", "favorite": favorite_payload(db, existing)}
    db.refresh(favorite)
    return {"status": "added", "favorite": favorite_payload(db, favorite)}


@router.delete("/favorites/{entity_type}/{entity_id}")
def remove_favorite(
    entity_type: str,
    entity_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if entity_type not in ("commodity", "mandi"):
        raise HTTPException(status_code=422, detail="entity_type must be commodity or mandi.")
    favorite = db.scalar(
        select(FarmerFavorite).where(
            FarmerFavorite.user_id == user.id,
            FarmerFavorite.entity_type == entity_type,
            FarmerFavorite.entity_id == entity_id,
        )
    )
    if favorite:
        db.delete(favorite)
        db.commit()
    return {"status": "removed"}


def _validate_alert_scope(
    db: Session, *, state_id, district_id, mandi_id
) -> tuple[int | None, int | None, int | None]:
    state = db.get(State, state_id) if state_id else None
    district = db.get(District, district_id) if district_id else None
    mandi = db.get(Mandi, mandi_id) if mandi_id else None
    if state_id and not state:
        raise HTTPException(status_code=404, detail="Selected state was not found.")
    if district_id and not district:
        raise HTTPException(status_code=404, detail="Selected district was not found.")
    if mandi_id and not mandi:
        raise HTTPException(status_code=404, detail="Selected mandi was not found.")
    if mandi:
        if state and state.id != mandi.state_id:
            raise HTTPException(status_code=422, detail="Selected mandi does not belong to that state.")
        if district and district.id != mandi.district_id:
            raise HTTPException(status_code=422, detail="Selected mandi does not belong to that district.")
        state_id, district_id = mandi.state_id, mandi.district_id
    elif district:
        if state and state.id != district.state_id:
            raise HTTPException(status_code=422, detail="Selected district does not belong to that state.")
        state_id = district.state_id
    return state_id, district_id, mandi_id


@router.get("/price-alerts")
def list_alerts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    alerts = db.scalars(
        select(PriceAlert).where(PriceAlert.user_id == user.id).order_by(PriceAlert.id.desc())
    ).all()
    return {"items": [alert_payload(db, a) for a in alerts], "total": len(alerts)}


@router.post("/price-alerts", status_code=201)
def create_alert(
    payload: PriceAlertCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not db.get(Commodity, payload.commodity_id):
        raise HTTPException(status_code=404, detail="Commodity not found.")
    count = db.scalar(select(func.count(PriceAlert.id)).where(PriceAlert.user_id == user.id)) or 0
    if count >= 50:
        raise HTTPException(status_code=409, detail="You can keep up to 50 price alerts.")
    state_id, district_id, mandi_id = _validate_alert_scope(
        db,
        state_id=payload.state_id,
        district_id=payload.district_id,
        mandi_id=payload.mandi_id,
    )
    alert = PriceAlert(
        user_id=user.id,
        commodity_id=payload.commodity_id,
        state_id=state_id,
        district_id=district_id,
        mandi_id=mandi_id,
        alert_type=payload.alert_type,
        condition=payload.condition,
        target_price=payload.target_price,
        threshold_pct=payload.threshold_pct,
        is_active=True,
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)
    evaluate_alerts(db, [alert.id])
    db.refresh(alert)
    return alert_payload(db, alert)


@router.patch("/price-alerts/{alert_id}")
def update_alert(
    alert_id: int,
    payload: PriceAlertUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = db.scalar(
        select(PriceAlert).where(PriceAlert.id == alert_id, PriceAlert.user_id == user.id)
    )
    if not alert:
        raise HTTPException(status_code=404, detail="Price alert not found.")
    data = payload.model_dump(exclude_unset=True)
    for field in ("alert_type", "condition", "target_price", "threshold_pct", "is_active"):
        if field in data and data[field] is not None:
            setattr(alert, field, data[field])
    db.commit()
    if alert.is_active:
        evaluate_alerts(db, [alert.id])
    db.refresh(alert)
    return alert_payload(db, alert)


@router.delete("/price-alerts/{alert_id}")
def delete_alert(
    alert_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    alert = db.scalar(
        select(PriceAlert).where(PriceAlert.id == alert_id, PriceAlert.user_id == user.id)
    )
    if not alert:
        raise HTTPException(status_code=404, detail="Price alert not found.")
    db.delete(alert)
    db.commit()
    return {"message": "Price alert deleted."}


@router.get("/notifications")
def list_notifications(
    unread_only: bool = False,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conditions = [Notification.user_id == user.id]
    if unread_only:
        conditions.append(Notification.is_read.is_(False))
    total = db.scalar(select(func.count(Notification.id)).where(*conditions)) or 0
    unread = db.scalar(
        select(func.count(Notification.id)).where(
            Notification.user_id == user.id, Notification.is_read.is_(False)
        )
    ) or 0
    items = db.scalars(
        select(Notification)
        .where(*conditions)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "items": [notification_payload(n) for n in items],
        "total": int(total),
        "unread_count": int(unread),
        "limit": limit,
        "offset": offset,
    }


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notification = db.scalar(
        select(Notification).where(
            Notification.id == notification_id, Notification.user_id == user.id
        )
    )
    if not notification:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notification.is_read = True
    db.commit()
    return notification_payload(notification)


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return {"updated": int(result.rowcount or 0)}


@router.get("/saved-comparisons")
def list_saved_comparisons(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(SavedComparison)
        .where(SavedComparison.user_id == user.id)
        .order_by(SavedComparison.created_at.desc(), SavedComparison.id.desc())
    ).all()
    items = []
    for row in rows:
        commodity = db.get(Commodity, row.commodity_id)
        mandis = db.scalars(select(Mandi).where(Mandi.id.in_(row.mandi_ids or []))).all() if row.mandi_ids else []
        items.append(
            {
                "id": row.id,
                "title": row.title,
                "commodity_id": row.commodity_id,
                "commodity_name": commodity.name if commodity else None,
                "mandi_ids": row.mandi_ids or [],
                "mandi_names": [m.name for m in mandis],
                "notes": row.notes,
                "created_at": iso(row.created_at),
            }
        )
    return {"items": items}


@router.post("/saved-comparisons", status_code=201)
def create_saved_comparison(
    payload: SavedComparisonCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    commodity = db.get(Commodity, payload.commodity_id)
    if not commodity:
        raise HTTPException(status_code=404, detail="Commodity not found.")
    row = SavedComparison(
        user_id=user.id,
        title=payload.title,
        commodity_id=payload.commodity_id,
        mandi_ids=payload.mandi_ids,
        notes=payload.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "title": row.title,
        "commodity_id": row.commodity_id,
        "commodity_name": commodity.name,
        "mandi_ids": row.mandi_ids,
        "notes": row.notes,
        "created_at": iso(row.created_at),
    }


@router.delete("/saved-comparisons/{comparison_id}")
def delete_saved_comparison(
    comparison_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.scalar(
        select(SavedComparison).where(
            SavedComparison.id == comparison_id, SavedComparison.user_id == user.id
        )
    )
    if not row:
        raise HTTPException(status_code=404, detail="Saved comparison not found.")
    db.delete(row)
    db.commit()
    return {"status": "deleted"}


@router.get("/selling-estimates")
def list_selling_estimates(
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(SellingEstimate)
        .where(SellingEstimate.user_id == user.id)
        .order_by(SellingEstimate.created_at.desc(), SellingEstimate.id.desc())
        .limit(limit)
    ).all()
    items = []
    for r in rows:
        commodity = db.get(Commodity, r.commodity_id) if r.commodity_id else None
        mandi = db.get(Mandi, r.mandi_id) if r.mandi_id else None
        items.append(
            {
                "id": r.id,
                "commodity_id": r.commodity_id,
                "commodity_name": commodity.name if commodity else None,
                "mandi_id": r.mandi_id,
                "mandi_name": mandi.name if mandi else None,
                "quantity_entered": num(r.quantity_entered),
                "unit_entered": r.unit_entered,
                "quantity_quintals": num(r.quantity_quintals),
                "expected_price_per_quintal": num(r.expected_price_per_quintal),
                "transport_cost": num(r.transport_cost),
                "handling_cost": num(r.handling_cost),
                "other_cost": num(r.other_cost),
                "gross_value": num(r.gross_value),
                "estimated_net_realization": num(r.estimated_net_realization),
                "created_at": iso(r.created_at),
            }
        )
    return {"items": items}

