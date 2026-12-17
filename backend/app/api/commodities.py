from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.serializers import num
from app.core.database import get_db
from app.models import Commodity, DataSource, Mandi, MandiPrice, PriceHistory, State


router = APIRouter(prefix="/commodities", tags=["Commodities"])


def _latest_commodity_stats(db: Session) -> tuple[object | None, dict[int, dict]]:
    latest = db.scalar(
        select(func.max(MandiPrice.market_date)).where(MandiPrice.record_type == "daily_reported")
    )
    if not latest:
        return None, {}
    rows = db.execute(
        select(
            MandiPrice.commodity_id,
            func.count(MandiPrice.id),
            func.count(func.distinct(MandiPrice.mandi_id)),
            func.avg(MandiPrice.min_price),
            func.avg(MandiPrice.max_price),
            func.avg(MandiPrice.modal_price),
        )
        .where(
            MandiPrice.market_date == latest,
            MandiPrice.record_type == "daily_reported",
        )
        .group_by(MandiPrice.commodity_id)
    ).all()
    stats = {
        int(row[0]): {
            "records_latest": int(row[1] or 0),
            "mandis_latest": int(row[2] or 0),
            "avg_min_price": num(row[3]),
            "avg_max_price": num(row[4]),
            "avg_modal_price": num(row[5]),
        }
        for row in rows
    }
    return latest, stats


@router.get("")
def list_commodities(
    search: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=300),
    db: Session = Depends(get_db),
):
    latest, stats = _latest_commodity_stats(db)
    stmt = select(Commodity).where(Commodity.is_active.is_(True))
    if search:
        clean = search.strip().replace("%", "").replace("_", "")
        if clean:
            stmt = stmt.where(Commodity.name.ilike(f"%{clean}%"))
    commodities = db.scalars(stmt).all()
    items = []
    for c in commodities:
        info = stats.get(c.id)
        items.append(
            {
                "id": c.id,
                "name": c.name,
                "commodity_group": c.commodity_group,
                "local_names": c.local_names or {},
                "image_path": c.image_path,
                "alt_text": c.alt_text,
                "has_latest_report": info is not None,
                "latest": info,
            }
        )
    if search:
        items.sort(key=lambda x: x["name"])
    else:
        items.sort(
            key=lambda x: (-(x["latest"]["records_latest"] if x["latest"] else 0), x["name"])
        )
    return {
        "items": items[:limit],
        "total": len(items),
        "latest_market_date": latest.isoformat() if latest else None,
    }


@router.get("/{commodity_id}")
def get_commodity(commodity_id: int, db: Session = Depends(get_db)):
    commodity = db.get(Commodity, commodity_id)
    if not commodity:
        raise HTTPException(status_code=404, detail="Commodity not found.")
    latest, stats = _latest_commodity_stats(db)
    info = stats.get(commodity_id, {})
    quantities = None
    top_markets: list[dict] = []
    available_dates: list[str] = []
    if latest:
        rows = db.execute(
            select(
                MandiPrice,
                Mandi.name,
                Mandi.district_id,
                State.name,
            )
            .join(Mandi, Mandi.id == MandiPrice.mandi_id)
            .join(State, State.id == MandiPrice.state_id)
            .where(
                MandiPrice.commodity_id == commodity_id,
                MandiPrice.market_date == latest,
                MandiPrice.record_type == "daily_reported",
            )
            .order_by(MandiPrice.modal_price.desc().nullslast())
            .limit(10)
        ).all()
        for price, mandi_name, district_id, state_name in rows:
            top_markets.append(
                {
                    "mandi_id": price.mandi_id,
                    "mandi_name": mandi_name,
                    "district_id": district_id,
                    "state_name": state_name,
                    "market_date": price.market_date.isoformat(),
                    "min_price": num(price.min_price),
                    "max_price": num(price.max_price),
                    "modal_price": num(price.modal_price),
                    "variety": price.variety,
                    "price_unit": price.price_unit,
                }
            )
    available_dates = [
        d.isoformat()
        for d in db.scalars(
            select(func.distinct(PriceHistory.market_date))
            .where(PriceHistory.commodity_id == commodity_id)
            .order_by(PriceHistory.market_date.desc())
            .limit(30)
        ).all()
    ]
    varieties = [
        {"name": name, "records_latest": int(count)}
        for name, count in db.execute(
            select(MandiPrice.variety, func.count(MandiPrice.id))
            .where(
                MandiPrice.commodity_id == commodity_id,
                MandiPrice.market_date == latest if latest else False,
            )
            .group_by(MandiPrice.variety)
            .order_by(func.count(MandiPrice.id).desc())
            .limit(20)
        ).all()
    ]
    return {
        "id": commodity.id,
        "name": commodity.name,
        "commodity_group": commodity.commodity_group,
        "latest_market_date": latest.isoformat() if latest else None,
        "latest_stats": info,
        "top_markets_latest": top_markets,
        "available_history_dates": available_dates,
        "varieties_latest": varieties,
        "arrival_data_available": False,
    }

