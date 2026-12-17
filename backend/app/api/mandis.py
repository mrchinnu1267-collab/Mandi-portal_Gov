from __future__ import annotations

import math
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.serializers import iso, mandi_payload, num
from app.core.database import get_db
from app.models import (
    Commodity,
    DataSource,
    District,
    Mandi,
    MandiPrice,
    PriceHistory,
    State,
)


router = APIRouter(prefix="/mandis", tags=["Mandis"])


EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


@router.get("")
def list_mandis(
    state_id: int | None = Query(default=None, gt=0),
    district_id: int | None = Query(default=None, gt=0),
    search: str | None = Query(default=None, max_length=100),
    has_coordinates: bool | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    filters = []
    if state_id:
        filters.append(Mandi.state_id == state_id)
    if district_id:
        filters.append(Mandi.district_id == district_id)
    if search and search.strip():
        clean = search.strip().replace("%", "").replace("_", "")
        filters.append(Mandi.name.ilike(f"%{clean}%"))
    if has_coordinates is True:
        filters.extend([Mandi.latitude.is_not(None), Mandi.longitude.is_not(None)])
    elif has_coordinates is False:
        filters.append(Mandi.latitude.is_(None))
    total = db.scalar(select(func.count(Mandi.id)).where(*filters)) or 0
    mandis = db.scalars(
        select(Mandi).where(*filters).order_by(Mandi.name).limit(limit).offset(offset)
    ).all()
    return {
        "items": [mandi_payload(db, m) for m in mandis],
        "total": int(total),
        "limit": limit,
        "offset": offset,
    }


def _latest_prices_for_mandis(
    db: Session, mandi_ids: list[int], commodity_id: int | None = None, per_mandi: int = 3
) -> dict[int, list[dict[str, Any]]]:
    result: dict[int, list[dict[str, Any]]] = {mid: [] for mid in mandi_ids}
    if not mandi_ids:
        return result
    # Latest reported date per commodity; avoids hiding a mandi's current crop
    # because another crop was not reported that day.
    stmt = (
        select(
            MandiPrice.mandi_id,
            MandiPrice.commodity_id,
            Commodity.name,
            MandiPrice.min_price,
            MandiPrice.max_price,
            MandiPrice.modal_price,
            MandiPrice.market_date,
            MandiPrice.variety,
            MandiPrice.price_unit,
            MandiPrice.source_id,
            MandiPrice.record_type,
            DataSource.code,
        )
        .join(Commodity, Commodity.id == MandiPrice.commodity_id)
        .join(DataSource, DataSource.id == MandiPrice.source_id)
        .where(
            MandiPrice.mandi_id.in_(mandi_ids),
            MandiPrice.record_type == "daily_reported",
        )
        .order_by(MandiPrice.mandi_id, MandiPrice.commodity_id, MandiPrice.market_date.desc(), MandiPrice.modal_price.desc().nullslast())
    )
    if commodity_id:
        stmt = stmt.where(MandiPrice.commodity_id == commodity_id)
    seen: set[tuple[int, int]] = set()
    for row in db.execute(stmt).all():
        mandi_id, cid = int(row[0]), int(row[1])
        if (mandi_id, cid) in seen:
            continue
        seen.add((mandi_id, cid))
        if len(result[mandi_id]) >= per_mandi:
            continue
        result[mandi_id].append(
            {
                "commodity_id": cid,
                "commodity_name": row[2],
                "min_price": num(row[3]),
                "max_price": num(row[4]),
                "modal_price": num(row[5]),
                "market_date": row[6].isoformat(),
                "variety": row[7],
                "price_unit": row[8],
                "source_code": row[11],
                "record_type": row[10],
            }
        )
    return result


def _infer_mandi_type(name: str) -> str:
    low = name.lower()
    if "rythu" in low or "raitha" in low:
        return "Rythu Bazar"
    if "uzhavar" in low or "sandhai" in low:
        return "Uzhavar Sandhai"
    if "krishi" in low or "upaj" in low or "krushi" in low:
        return "Krishi Upaj Mandi"
    if "apmc" in low:
        return "APMC"
    return "Wholesale / Local Market"


@router.get("/map")
def map_mandis(
    state_id: int | None = Query(default=None, gt=0),
    district_id: int | None = Query(default=None, gt=0),
    commodity_id: int | None = Query(default=None, gt=0),
    mandi_type: str | None = Query(default=None, max_length=60),
    search: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=250, ge=1, le=500),
    db: Session = Depends(get_db),
):
    filters = [Mandi.latitude.is_not(None), Mandi.longitude.is_not(None)]
    if state_id:
        filters.append(Mandi.state_id == state_id)
    if district_id:
        filters.append(Mandi.district_id == district_id)
    if search and search.strip():
        clean = search.strip().replace("%", "").replace("_", "")
        filters.append(Mandi.name.ilike(f"%{clean}%"))
    mandis = db.scalars(select(Mandi).where(*filters).order_by(Mandi.name).limit(limit * 2)).all()
    if mandi_type and mandi_type.strip():
        mandis = [m for m in mandis if _infer_mandi_type(m.name).lower() == mandi_type.strip().lower()]
    mandis = mandis[:limit]
    prices = _latest_prices_for_mandis(db, [m.id for m in mandis], commodity_id=commodity_id)
    states = {s.id: s.name for s in db.scalars(select(State)).all()}
    districts = {d.id: d.name for d in db.scalars(select(District)).all()}
    items = [
        {
            "id": m.id,
            "name": m.name,
            "mandi_type": _infer_mandi_type(m.name),
            "state_id": m.state_id,
            "state_name": states.get(m.state_id),
            "district_id": m.district_id,
            "district_name": districts.get(m.district_id),
            "latitude": num(m.latitude),
            "longitude": num(m.longitude),
            "latest_prices": prices.get(m.id, []),
        }
        for m in mandis
    ]
    return {"items": items, "total": len(items)}


@router.get("/nearby")
def nearby_mandis(
    latitude: float = Query(ge=-90, le=90),
    longitude: float = Query(ge=-180, le=180),
    radius_km: float = Query(default=100, ge=1, le=1000),
    limit: int = Query(default=50, ge=1, le=200),
    commodity_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
):
    if commodity_id and not db.get(Commodity, commodity_id):
        raise HTTPException(status_code=404, detail="Commodity not found.")
    lat_delta = radius_km / 110.574
    lon_delta = radius_km / max(0.01, 111.320 * math.cos(math.radians(latitude)))
    candidates = db.scalars(
        select(Mandi).where(
            Mandi.latitude.is_not(None),
            Mandi.longitude.is_not(None),
            Mandi.latitude.between(max(-90, latitude - lat_delta), min(90, latitude + lat_delta)),
            Mandi.longitude.between(max(-180, longitude - lon_delta), min(180, longitude + lon_delta)),
        )
    ).all()
    nearby: list[tuple[float, Mandi]] = []
    for mandi in candidates:
        distance = haversine_km(latitude, longitude, float(mandi.latitude), float(mandi.longitude))
        if distance <= radius_km:
            nearby.append((distance, mandi))
    nearby.sort(key=lambda item: item[0])
    selected = nearby[:limit]
    prices = _latest_prices_for_mandis(db, [m.id for _, m in selected], commodity_id=commodity_id)
    states = {s.id: s.name for s in db.scalars(select(State)).all()}
    districts = {d.id: d.name for d in db.scalars(select(District)).all()}
    items = []
    for distance, mandi in selected:
        items.append(
            {
                "id": mandi.id,
                "name": mandi.name,
                "mandi_type": _infer_mandi_type(mandi.name),
                "state_id": mandi.state_id,
                "state_name": states.get(mandi.state_id),
                "district_id": mandi.district_id,
                "district_name": districts.get(mandi.district_id),
                "latitude": num(mandi.latitude),
                "longitude": num(mandi.longitude),
                "distance_km": round(distance, 1),
                "geocode_source": mandi.geocode_source,
                "geocode_accuracy": mandi.geocode_accuracy,
                "latest_prices": prices.get(mandi.id, []),
                "directions_url": (
                    f"https://www.openstreetmap.org/directions?from={latitude},{longitude}"
                    f"&to={float(mandi.latitude)},{float(mandi.longitude)}"
                ),
            }
        )
    return {
        "origin": {"latitude": latitude, "longitude": longitude},
        "radius_km": radius_km,
        "count_mandis_with_geocodes": len(nearby),
        "items": items,
        "note": (
            "Distances are straight-line Haversine estimates from the supplied coordinates. "
            "Only mandis with an OpenStreetMap/administrator geocode are included. "
            "A nearer mandi does not necessarily offer the best net selling price."
        ),
    }


@router.get("/{mandi_id}")
def get_mandi(mandi_id: int, db: Session = Depends(get_db)):
    mandi = db.get(Mandi, mandi_id)
    if not mandi:
        raise HTTPException(status_code=404, detail="Mandi not found.")
    latest_date = db.scalar(
        select(func.max(MandiPrice.market_date)).where(
            MandiPrice.mandi_id == mandi_id, MandiPrice.record_type == "daily_reported"
        )
    )
    recent_prices: list[dict[str, Any]] = []
    if latest_date:
        rows = db.execute(
            select(MandiPrice, Commodity.name, DataSource.code, DataSource.name, DataSource.is_official)
            .join(Commodity, Commodity.id == MandiPrice.commodity_id)
            .join(DataSource, DataSource.id == MandiPrice.source_id)
            .where(
                MandiPrice.mandi_id == mandi_id,
                MandiPrice.market_date == latest_date,
                MandiPrice.record_type == "daily_reported",
            )
            .order_by(MandiPrice.modal_price.desc().nullslast())
            .limit(100)
        ).all()
        for price, commodity_name, source_code, source_name, is_official in rows:
            recent_prices.append(
                {
                    "id": price.id,
                    "commodity_id": price.commodity_id,
                    "commodity_name": commodity_name,
                    "variety": price.variety,
                    "grade": price.grade,
                    "min_price": num(price.min_price),
                    "max_price": num(price.max_price),
                    "modal_price": num(price.modal_price),
                    "arrival_qty": num(price.arrival_qty),
                    "arrival_unit": price.arrival_unit,
                    "market_date": price.market_date.isoformat(),
                    "price_unit": price.price_unit,
                    "source_code": source_code,
                    "source_name": source_name,
                    "is_official": is_official,
                    "record_type": price.record_type,
                    "observed_at": iso(price.observed_at),
                    "last_updated_at": iso(price.last_updated_at),
                }
            )
    payload = mandi_payload(db, mandi)
    payload.update(
        {
            "latest_market_date": latest_date.isoformat() if latest_date else None,
            "latest_prices": recent_prices,
            "history_available": bool(
                db.scalar(select(PriceHistory.id).where(PriceHistory.mandi_id == mandi_id).limit(1))
            ),
        }
    )
    return payload
