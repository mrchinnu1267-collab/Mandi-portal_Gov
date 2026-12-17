from __future__ import annotations

import logging
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Commodity, Mandi, MandiPrice, Notification, PriceAlert, PriceHistory


logger = logging.getLogger("bmc.alerts")


def _previous_modal_price(db: Session, price: MandiPrice) -> Decimal | None:
    return db.scalar(
        select(PriceHistory.modal_price)
        .where(
            PriceHistory.mandi_id == price.mandi_id,
            PriceHistory.commodity_id == price.commodity_id,
            PriceHistory.market_date < price.market_date,
            PriceHistory.modal_price.is_not(None),
        )
        .order_by(PriceHistory.market_date.desc())
        .limit(1)
    )


def evaluate_alerts(db: Session, alert_ids: list[int] | None = None) -> int:
    """Create at most one notification per (alert, qualifying price record).

    Supports:
    - target_price (above / below)
    - pct_increase (modal price rose >= threshold_pct vs previous observation)
    - pct_decrease (modal price fell >= threshold_pct vs previous observation)
    - new_record (any newly reported daily observation for the crop/market)
    """

    stmt = select(PriceAlert).where(PriceAlert.is_active.is_(True))
    if alert_ids:
        stmt = stmt.where(PriceAlert.id.in_(alert_ids))
    alerts = db.scalars(stmt).all()
    created = 0
    for alert in alerts:
        alert_type = getattr(alert, "alert_type", "target_price") or "target_price"
        price_stmt = select(MandiPrice).where(
            MandiPrice.commodity_id == alert.commodity_id,
            MandiPrice.record_type == "daily_reported",
            MandiPrice.modal_price.is_not(None),
        )
        if alert.mandi_id:
            price_stmt = price_stmt.where(MandiPrice.mandi_id == alert.mandi_id)
        if alert.district_id:
            price_stmt = price_stmt.where(MandiPrice.district_id == alert.district_id)
        if alert.state_id:
            price_stmt = price_stmt.where(MandiPrice.state_id == alert.state_id)

        if alert_type == "target_price":
            if alert.condition == "below":
                price_stmt = price_stmt.where(
                    MandiPrice.modal_price <= alert.target_price
                ).order_by(MandiPrice.market_date.desc(), MandiPrice.modal_price.asc())
            else:
                price_stmt = price_stmt.where(
                    MandiPrice.modal_price >= alert.target_price
                ).order_by(MandiPrice.market_date.desc(), MandiPrice.modal_price.desc())
        else:
            price_stmt = price_stmt.order_by(MandiPrice.market_date.desc(), MandiPrice.id.desc())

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

            qualifies = False
            detail_reason = ""
            if alert_type == "target_price":
                qualifies = True
                detail_reason = (
                    f"Your target was {'at or above' if alert.condition == 'above' else 'at or below'} "
                    f"Rs {alert.target_price:,.0f}/quintal."
                )
            elif alert_type == "new_record":
                qualifies = True
                detail_reason = "New reported price record available for your watched crop."
            elif alert_type in ("pct_increase", "pct_decrease") and alert.threshold_pct:
                prev = _previous_modal_price(db, price)
                if prev and prev > 0 and price.modal_price is not None:
                    pct_change = ((price.modal_price - prev) / prev) * Decimal("100")
                    if alert_type == "pct_increase" and pct_change >= alert.threshold_pct:
                        qualifies = True
                        detail_reason = f"Modal price increased by {pct_change:.1f}% (from Rs {prev:,.0f} to Rs {price.modal_price:,.0f})."
                    elif alert_type == "pct_decrease" and (-pct_change) >= alert.threshold_pct:
                        qualifies = True
                        detail_reason = f"Modal price decreased by {abs(pct_change):.1f}% (from Rs {prev:,.0f} to Rs {price.modal_price:,.0f})."

            if not qualifies:
                continue

            commodity = db.get(Commodity, alert.commodity_id)
            mandi = db.get(Mandi, price.mandi_id)
            title = f"{commodity.name if commodity else 'Commodity'} price alert: Rs {price.modal_price:,.0f}/quintal"
            message = (
                f"{commodity.name if commodity else 'Commodity'} at {mandi.name if mandi else 'mandi'} "
                f"was reported at Rs {price.modal_price:,.0f} per quintal on "
                f"{price.market_date.isoformat()}. {detail_reason} "
                f"This is a daily reported price, not a live auction price."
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
                        "alert_type": alert_type,
                        "condition": alert.condition,
                        "target_price": float(alert.target_price),
                        "threshold_pct": float(alert.threshold_pct) if alert.threshold_pct else None,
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
