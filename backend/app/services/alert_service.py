from __future__ import annotations

import logging
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Commodity, Mandi, MandiPrice, Notification, PriceAlert


logger = logging.getLogger("bmc.alerts")


def evaluate_alerts(db: Session, alert_ids: list[int] | None = None) -> int:
    """Create at most one notification per (alert, qualifying price record).

    A qualifying price is a newly reported daily observation whose modal price
    meets the alert's above/below target. Notifications always include the
    actual market date; no notification is sent for an unmet condition.
    """

    stmt = select(PriceAlert).where(PriceAlert.is_active.is_(True))
    if alert_ids:
        stmt = stmt.where(PriceAlert.id.in_(alert_ids))
    alerts = db.scalars(stmt).all()
    created = 0
    for alert in alerts:
        price_stmt = select(MandiPrice).where(
            MandiPrice.commodity_id == alert.commodity_id,
            MandiPrice.record_type == "daily_reported",
        )
        if alert.mandi_id:
            price_stmt = price_stmt.where(MandiPrice.mandi_id == alert.mandi_id)
        if alert.district_id:
            price_stmt = price_stmt.where(MandiPrice.district_id == alert.district_id)
        if alert.state_id:
            price_stmt = price_stmt.where(MandiPrice.state_id == alert.state_id)
        if alert.condition == "below":
            price_stmt = price_stmt.where(
                MandiPrice.modal_price.is_not(None), MandiPrice.modal_price <= alert.target_price
            ).order_by(MandiPrice.market_date.desc(), MandiPrice.modal_price.asc())
        else:
            price_stmt = price_stmt.where(
                MandiPrice.modal_price.is_not(None), MandiPrice.modal_price >= alert.target_price
            ).order_by(MandiPrice.market_date.desc(), MandiPrice.modal_price.desc())
        candidates = db.scalars(price_stmt.limit(25)).all()
        for price in candidates:
            exists = db.scalar(
                select(Notification.id).where(
                    Notification.price_alert_id == alert.id,
                    Notification.mandi_price_id == price.id,
                )
            )
            if exists:
                continue
            commodity = db.get(Commodity, alert.commodity_id)
            mandi = db.get(Mandi, price.mandi_id)
            title = f"{commodity.name if commodity else 'Commodity'} price alert: Rs {price.modal_price:,.0f}/quintal"
            message = (
                f"{commodity.name if commodity else 'Commodity'} at {mandi.name if mandi else 'mandi'} "
                f"was reported at Rs {price.modal_price:,.0f} per quintal on "
                f"{price.market_date.isoformat()}. Your target was "
                f"{'at or above' if alert.condition == 'above' else 'at or below'} "
                f"Rs {alert.target_price:,.0f}. This is a daily reported price, not a live auction price."
            )
            db.add(
                Notification(
                    user_id=alert.user_id,
                    price_alert_id=alert.id,
                    mandi_price_id=price.id,
                    title=title,
                    message=message,
                    data={
                        "mandi_id": price.mandi_id,
                        "mandi_name": mandi.name if mandi else None,
                        "commodity_id": price.commodity_id,
                        "commodity_name": commodity.name if commodity else None,
                        "market_date": price.market_date.isoformat(),
                        "modal_price": float(price.modal_price) if price.modal_price else None,
                        "price_unit": price.price_unit,
                        "condition": alert.condition,
                        "target_price": float(alert.target_price),
                        "record_type": price.record_type,
                    },
                )
            )
            alert.last_triggered_at = datetime.now(timezone.utc)
            created += 1
            break
    if created:
        db.commit()
    return created

