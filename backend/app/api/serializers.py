from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Commodity,
    District,
    FarmerFavorite,
    Mandi,
    Notification,
    PriceAlert,
    State,
    User,
)


LANGUAGE_CODES = ("en", "te", "hi", "ta", "kn", "ml", "mr", "bn", "gu", "pa", "or")


def num(value: Decimal | float | int | None) -> float | None:
    return None if value is None else float(value)


def iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def user_payload(db: Session, user: User) -> dict[str, Any]:
    profile = user.profile
    state = db.get(State, profile.state_id) if profile and profile.state_id else None
    district = db.get(District, profile.district_id) if profile and profile.district_id else None
    mandi = db.get(Mandi, profile.mandi_id) if profile and profile.mandi_id else None
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role.name if user.role else None,
        "role_description": user.role.description if user.role else None,
        "permissions": sorted(p.code for p in user.role.permissions) if user.role else [],
        "is_active": user.is_active,
        "created_at": iso(user.created_at),
        "profile": {
            "preferred_language": profile.preferred_language if profile else "en",
            "state_id": profile.state_id if profile else None,
            "state_name": state.name if state else None,
            "district_id": profile.district_id if profile else None,
            "district_name": district.name if district else None,
            "mandi_id": profile.mandi_id if profile else None,
            "mandi_name": mandi.name if mandi else None,
            "village": profile.village if profile else None,
            "notification_preferences": (
                profile.notification_preferences if profile else {"in_app": True, "email": False}
            ),
        },
    }


def favorite_payload(db: Session, favorite: FarmerFavorite) -> dict[str, Any]:
    if favorite.entity_type == "commodity":
        commodity = db.get(Commodity, favorite.entity_id)
        return {
            "id": favorite.id,
            "entity_type": "commodity",
            "entity_id": favorite.entity_id,
            "name": commodity.name if commodity else "Unavailable commodity",
            "created_at": iso(favorite.created_at),
        }
    mandi = db.get(Mandi, favorite.entity_id)
    district = db.get(District, mandi.district_id) if mandi else None
    state = db.get(State, mandi.state_id) if mandi else None
    return {
        "id": favorite.id,
        "entity_type": "mandi",
        "entity_id": favorite.entity_id,
        "name": mandi.name if mandi else "Unavailable mandi",
        "district_name": district.name if district else None,
        "state_name": state.name if state else None,
        "created_at": iso(favorite.created_at),
    }


def alert_payload(db: Session, alert: PriceAlert) -> dict[str, Any]:
    commodity = db.get(Commodity, alert.commodity_id)
    state = db.get(State, alert.state_id) if alert.state_id else None
    district = db.get(District, alert.district_id) if alert.district_id else None
    mandi = db.get(Mandi, alert.mandi_id) if alert.mandi_id else None
    return {
        "id": alert.id,
        "commodity_id": alert.commodity_id,
        "commodity_name": commodity.name if commodity else None,
        "state_id": alert.state_id,
        "state_name": state.name if state else None,
        "district_id": alert.district_id,
        "district_name": district.name if district else None,
        "mandi_id": alert.mandi_id,
        "mandi_name": mandi.name if mandi else None,
        "alert_type": getattr(alert, "alert_type", "target_price"),
        "condition": alert.condition,
        "target_price": num(alert.target_price),
        "threshold_pct": num(getattr(alert, "threshold_pct", None)),
        "is_active": alert.is_active,
        "last_triggered_at": iso(alert.last_triggered_at),
        "created_at": iso(alert.created_at),
        "updated_at": iso(alert.updated_at),
    }


def notification_payload(notification: Notification) -> dict[str, Any]:
    return {
        "id": notification.id,
        "price_alert_id": notification.price_alert_id,
        "mandi_price_id": notification.mandi_price_id,
        "title": notification.title,
        "message": notification.message,
        "data": notification.data or {},
        "is_read": notification.is_read,
        "created_at": iso(notification.created_at),
    }


def mandi_payload(db: Session, mandi: Mandi) -> dict[str, Any]:
    district = db.get(District, mandi.district_id)
    state = db.get(State, mandi.state_id)
    return {
        "id": mandi.id,
        "name": mandi.name,
        "state_id": mandi.state_id,
        "state_name": state.name if state else None,
        "district_id": mandi.district_id,
        "district_name": district.name if district else None,
        "latitude": num(mandi.latitude),
        "longitude": num(mandi.longitude),
        "has_coordinates": mandi.latitude is not None and mandi.longitude is not None,
        "geocode_source": mandi.geocode_source,
        "geocode_label": mandi.geocode_label,
        "geocode_accuracy": mandi.geocode_accuracy,
        "agmarknet_id": mandi.agmarknet_id,
        "is_active": mandi.is_active,
    }

