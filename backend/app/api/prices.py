from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
import math
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_optional_user
from app.api.mandis import haversine_km
from app.api.serializers import iso, num
from app.core.database import get_db
from app.models import (
    Commodity,
    DataSource,
    District,
    Mandi,
    MandiPrice,
    PriceHistory,
    SellingEstimate,
    State,
    User,
)
from app.schemas import CalculatorRequest


router = APIRouter(tags=["Prices"])


PRICE_SELECT = (
    select(
        MandiPrice,
        Mandi.name.label("mandi_name"),
        District.name.label("district_name"),
        State.name.label("state_name"),
        Commodity.name.label("commodity_name"),
        DataSource.code.label("source_code"),
        DataSource.name.label("source_name"),
        DataSource.is_official.label("is_official"),
    )
    .join(Mandi, Mandi.id == MandiPrice.mandi_id)
    .join(District, District.id == MandiPrice.district_id)
    .join(State, State.id == MandiPrice.state_id)
    .join(Commodity, Commodity.id == MandiPrice.commodity_id)
    .join(DataSource, DataSource.id == MandiPrice.source_id)
)


def _price_item(row, price: MandiPrice | None = None) -> dict[str, Any]:
    price = price or row[0]
    return {
        "id": price.id,
        "state_id": price.state_id,
        "state_name": row.state_name,
        "district_id": price.district_id,
        "district_name": row.district_name,
        "mandi_id": price.mandi_id,
        "mandi_name": row.mandi_name,
        "commodity_id": price.commodity_id,
        "commodity_name": row.commodity_name,
        "variety": price.variety,
        "grade": price.grade,
        "min_price": num(price.min_price),
        "max_price": num(price.max_price),
        "modal_price": num(price.modal_price),
        "price_unit": price.price_unit,
        "arrival_qty": num(price.arrival_qty),
        "arrival_unit": price.arrival_unit,
        "market_date": price.market_date.isoformat(),
        "source_code": row.source_code,
        "source_name": row.source_name,
        "is_official": bool(row.is_official),
        "record_type": price.record_type,
        "is_original": price.is_original,
        "review_status": price.review_status,
        "observed_at": iso(price.observed_at),
        "last_updated_at": iso(price.last_updated_at),
    }


def _latest_daily_date(db: Session) -> date | None:
    return db.scalar(
        select(func.max(MandiPrice.market_date)).where(MandiPrice.record_type == "daily_reported")
    )


@router.get("/prices")
@router.get("/prices/latest")
def list_prices(
    state_id: int | None = Query(default=None, gt=0),
    district_id: int | None = Query(default=None, gt=0),
    mandi_id: int | None = Query(default=None, gt=0),
    commodity_id: int | None = Query(default=None, gt=0),
    variety: str | None = Query(default=None, max_length=120),
    market_date: date | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    modal_min: float | None = Query(default=None, ge=0),
    modal_max: float | None = Query(default=None, ge=0),
    has_arrival: bool | None = Query(default=None),
    latest_only: bool = True,
    sort: str = Query(default="latest"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    if modal_min is not None and modal_max is not None and modal_min > modal_max:
        raise HTTPException(status_code=422, detail="Minimum modal price cannot exceed maximum modal price.")
    if sort not in {"latest", "modal_desc", "modal_asc", "min_desc", "max_desc"}:
        raise HTTPException(status_code=422, detail="Unsupported sort option.")
    as_of = _latest_daily_date(db)
    conditions = [MandiPrice.record_type == "daily_reported"]
    if state_id:
        conditions.append(MandiPrice.state_id == state_id)
    if district_id:
        conditions.append(MandiPrice.district_id == district_id)
    if mandi_id:
        conditions.append(MandiPrice.mandi_id == mandi_id)
    if commodity_id:
        conditions.append(MandiPrice.commodity_id == commodity_id)
    if variety and variety.strip():
        conditions.append(MandiPrice.variety.ilike(f"%{variety.strip()}%"))
    if market_date:
        conditions.append(MandiPrice.market_date == market_date)
    else:
        if date_from:
            conditions.append(MandiPrice.market_date >= date_from)
        if date_to:
            conditions.append(MandiPrice.market_date <= date_to)
        if latest_only and not date_from and not date_to and as_of:
            conditions.append(MandiPrice.market_date == as_of)
    if modal_min is not None:
        conditions.append(MandiPrice.modal_price >= modal_min)
    if modal_max is not None:
        conditions.append(MandiPrice.modal_price <= modal_max)
    if has_arrival is True:
        conditions.append(MandiPrice.arrival_qty.is_not(None))
    elif has_arrival is False:
        conditions.append(MandiPrice.arrival_qty.is_(None))

    total = db.scalar(select(func.count(MandiPrice.id)).where(*conditions)) or 0
    order = {
        "latest": (MandiPrice.market_date.desc(), MandiPrice.modal_price.desc().nullslast()),
        "modal_desc": (MandiPrice.modal_price.desc().nullslast(), MandiPrice.market_date.desc()),
        "modal_asc": (MandiPrice.modal_price.asc().nullsfirst(), MandiPrice.market_date.desc()),
        "min_desc": (MandiPrice.min_price.desc().nullslast(), MandiPrice.market_date.desc()),
        "max_desc": (MandiPrice.max_price.desc().nullslast(), MandiPrice.market_date.desc()),
    }[sort]
    rows = db.execute(
        PRICE_SELECT.where(*conditions).order_by(*order, MandiPrice.id).limit(limit).offset(offset)
    ).all()
    items = [_price_item(row) for row in rows]
    result_dates = [item["market_date"] for item in items]
    latest_observed = db.scalar(select(func.max(MandiPrice.last_updated_at)))
    return {
        "items": items,
        "total": int(total),
        "limit": limit,
        "offset": offset,
        "latest_data_date": as_of.isoformat() if as_of else None,
        "result_dates": sorted(set(result_dates)),
        "last_synchronized_at": iso(latest_observed),
        "sort": sort,
        "filters": {
            "state_id": state_id,
            "district_id": district_id,
            "mandi_id": mandi_id,
            "commodity_id": commodity_id,
            "variety": variety,
            "market_date": market_date.isoformat() if market_date else None,
            "date_from": date_from.isoformat() if date_from else None,
            "date_to": date_to.isoformat() if date_to else None,
            "modal_min": modal_min,
            "modal_max": modal_max,
            "has_arrival": has_arrival,
            "latest_only": latest_only,
        },
        "data_note": (
            "These are daily reported wholesale prices from the cited government source, "
            "not live auction or real-time prices."
        ),
    }


@router.get("/prices/history")
def price_history(
    commodity_id: int = Query(gt=0),
    mandi_id: int | None = Query(default=None, gt=0),
    state_id: int | None = Query(default=None, gt=0),
    district_id: int | None = Query(default=None, gt=0),
    variety: str | None = Query(default=None, max_length=120),
    days: int = Query(default=30, ge=1, le=730),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
):
    commodity = db.get(Commodity, commodity_id)
    if not commodity:
        raise HTTPException(status_code=404, detail="Commodity not found.")
    conditions = [PriceHistory.commodity_id == commodity_id, PriceHistory.modal_price.is_not(None)]
    if mandi_id:
        conditions.append(PriceHistory.mandi_id == mandi_id)
    if state_id:
        conditions.append(PriceHistory.state_id == state_id)
    if district_id:
        conditions.append(PriceHistory.district_id == district_id)
    if variety and variety.strip():
        conditions.append(PriceHistory.variety.ilike(f"%{variety.strip()}%"))
    scope_end = end_date or db.scalar(select(func.max(PriceHistory.market_date)).where(*conditions))
    if not scope_end:
        return {
            "commodity_id": commodity_id,
            "commodity_name": commodity.name,
            "requested_days": days,
            "available_from": None,
            "available_to": None,
            "series": [],
            "days_with_data": 0,
            "days_without_data": days,
            "coverage_pct": 0.0,
            "note": "No stored observations exist for this selection.",
        }
    start = scope_end - timedelta(days=days - 1)
    rows = db.scalars(
        select(PriceHistory)
        .where(*conditions, PriceHistory.market_date >= start, PriceHistory.market_date <= scope_end)
        .order_by(PriceHistory.market_date, PriceHistory.id)
    ).all()
    sources = {s.id: s.code for s in db.scalars(select(DataSource)).all()}
    buckets: dict[date, dict[str, Any]] = defaultdict(
        lambda: {
            "mins": [],
            "maxs": [],
            "modals": [],
            "mids": [],
            "kinds": set(),
            "sources": set(),
        }
    )
    for row in rows:
        b = buckets[row.market_date]
        if row.min_price is not None:
            b["mins"].append(float(row.min_price))
        if row.max_price is not None:
            b["maxs"].append(float(row.max_price))
        modal = float(row.modal_price) if row.modal_price is not None else None
        if modal is not None:
            b["modals"].append(modal)
        if row.min_price is not None and row.max_price is not None:
            b["mids"].append((float(row.min_price) + float(row.max_price)) / 2)
        elif modal is not None:
            b["mids"].append(modal)
        b["kinds"].add(row.record_type)
        b["sources"].add(sources.get(row.source_id, "unknown"))
    series = []
    for d in sorted(buckets):
        b = buckets[d]
        series.append(
            {
                "date": d.isoformat(),
                "min_price": round(sum(b["mins"]) / len(b["mins"]), 2) if b["mins"] else None,
                "max_price": round(sum(b["maxs"]) / len(b["maxs"]), 2) if b["maxs"] else None,
                "modal_price": round(sum(b["modals"]) / len(b["modals"]), 2) if b["modals"] else None,
                "avg_price": round(sum(b["mids"]) / len(b["mids"]), 2) if b["mids"] else None,
                "observation_count": len(b["modals"]) + (len(b["mins"]) if not b["modals"] else 0),
                "min_observations": len(b["mins"]),
                "max_observations": len(b["maxs"]),
                "modal_observations": len(b["modals"]),
                "record_types": sorted(b["kinds"]),
                "sources": sorted(b["sources"]),
            }
        )
    return {
        "commodity_id": commodity_id,
        "commodity_name": commodity.name,
        "mandi_id": mandi_id,
        "state_id": state_id,
        "days": days,
        "requested_days": days,
        "range_start": start.isoformat(),
        "range_end": scope_end.isoformat(),
        "available_from": series[0]["date"] if series else None,
        "available_to": series[-1]["date"] if series else None,
        "days_with_data": len(series),
        "days_without_data": days - len(series),
        "coverage_pct": round(len(series) / days * 100, 1),
        "series": series,
        "price_unit": "INR/quintal",
        "note": (
            "Daily averages are calculated from stored source observations for the selected scope. "
            "Missing dates are omitted, never interpolated. Weekly modal-only history has no "
            "min/max values (shown as gaps) and is never converted into a daily-reported record."
        ),
    }


@router.get("/prices/compare")
def compare_prices(
    commodity_id: int = Query(gt=0),
    state_id: int | None = Query(default=None, gt=0),
    district_id: int | None = Query(default=None, gt=0),
    mandi_ids: str | None = Query(default=None, max_length=500),
    latitude: float | None = Query(default=None, ge=-90, le=90),
    longitude: float | None = Query(default=None, ge=-180, le=180),
    days: int = Query(default=14, ge=1, le=60),
    limit: int = Query(default=40, ge=1, le=100),
    sort: str = Query(default="modal_desc"),
    db: Session = Depends(get_db),
):
    if (latitude is None) != (longitude is None):
        raise HTTPException(status_code=422, detail="Latitude and longitude must be supplied together.")
    if sort not in {"modal_desc", "modal_asc", "distance_asc", "mandi_asc"}:
        raise HTTPException(status_code=422, detail="Unsupported sort option.")
    commodity = db.get(Commodity, commodity_id)
    if not commodity:
        raise HTTPException(status_code=404, detail="Commodity not found.")
    as_of = db.scalar(
        select(func.max(MandiPrice.market_date)).where(MandiPrice.record_type == "daily_reported")
    )
    if not as_of:
        return {
            "commodity_id": commodity_id,
            "commodity_name": commodity.name,
            "items": [],
            "count": 0,
            "latest_data_date": None,
        }
    window_start = as_of - timedelta(days=days - 1)
    conditions = [
        MandiPrice.commodity_id == commodity_id,
        MandiPrice.record_type == "daily_reported",
        MandiPrice.market_date >= window_start,
        MandiPrice.modal_price.is_not(None),
    ]
    if state_id:
        conditions.append(MandiPrice.state_id == state_id)
    if district_id:
        conditions.append(MandiPrice.district_id == district_id)
    if mandi_ids:
        try:
            ids = [int(x) for x in mandi_ids.split(",") if x.strip()]
        except ValueError:
            raise HTTPException(status_code=422, detail="mandi_ids must be comma-separated integers.")
        if ids:
            conditions.append(MandiPrice.mandi_id.in_(ids[:200]))
    rows = db.execute(
        PRICE_SELECT.where(*conditions).order_by(
            MandiPrice.mandi_id,
            MandiPrice.market_date.desc(),
            MandiPrice.modal_price.desc(),
        )
    ).all()
    chosen: dict[int, Any] = {}
    for row in rows:
        price = row[0]
        if price.mandi_id not in chosen:
            chosen[price.mandi_id] = row
    items: list[dict[str, Any]] = []
    for row in chosen.values():
        price = row[0]
        item = _price_item(row, price)
        mandi = db.get(Mandi, price.mandi_id)
        item["distance_km"] = None
        if latitude is not None and longitude is not None and mandi and mandi.latitude is not None and mandi.longitude is not None:
            item["distance_km"] = round(
                haversine_km(latitude, longitude, float(mandi.latitude), float(mandi.longitude)), 1
            )
        item["freshness_days"] = (as_of - price.market_date).days
        items.append(item)
    if sort == "modal_asc":
        items.sort(key=lambda x: (x["modal_price"] is None, x["modal_price"] or 0))
    elif sort == "distance_asc":
        items.sort(key=lambda x: (x["distance_km"] is None, x["distance_km"] or 0, -(x["modal_price"] or 0)))
    elif sort == "mandi_asc":
        items.sort(key=lambda x: x["mandi_name"])
    else:
        items.sort(key=lambda x: -(x["modal_price"] or 0))
    total = len(items)
    items = items[:limit]
    highest = max(items, key=lambda x: x["modal_price"] or 0) if items else None
    lowest = min(items, key=lambda x: x["modal_price"] or 0) if items else None
    return {
        "commodity_id": commodity_id,
        "commodity_name": commodity.name,
        "latest_data_date": as_of.isoformat(),
        "window_start": window_start.isoformat(),
        "window_days": days,
        "count": total,
        "items": items,
        "best_reported": (
            {
                "mandi_id": highest["mandi_id"],
                "mandi_name": highest["mandi_name"],
                "modal_price": highest["modal_price"],
                "market_date": highest["market_date"],
            }
            if highest
            else None
        ),
        "spread": (
            round((highest["modal_price"] or 0) - (lowest["modal_price"] or 0), 2)
            if highest and lowest
            else None
        ),
        "note": (
            "One latest qualifying daily-reported record per mandi within the comparison window "
            "(highest modal variety where several are reported on the same date). Higher reported "
            "prices do not guarantee higher net proceeds after transport, fees and quality differences."
        ),
    }


calc_router = APIRouter(tags=["Farmer tools"])


@calc_router.post("/calculator/estimate")
def calculate_estimate(
    payload: CalculatorRequest,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if payload.commodity_id and not db.get(Commodity, payload.commodity_id):
        raise HTTPException(status_code=404, detail="Commodity not found.")
    if payload.mandi_id and not db.get(Mandi, payload.mandi_id):
        raise HTTPException(status_code=404, detail="Mandi not found.")
    qty_quintals = (
        payload.quantity / Decimal("100") if payload.unit == "kg" else payload.quantity
    )
    gross = (qty_quintals * payload.expected_price_per_quintal).quantize(Decimal("0.01"))
    costs = (payload.transport_cost + payload.handling_cost + payload.other_cost).quantize(Decimal("0.01"))
    net = (gross - costs).quantize(Decimal("0.01"))
    if user:
        db.add(
            SellingEstimate(
                user_id=user.id,
                commodity_id=payload.commodity_id,
                mandi_id=payload.mandi_id,
                quantity_entered=payload.quantity,
                unit_entered=payload.unit,
                quantity_quintals=qty_quintals.quantize(Decimal("0.0001")),
                expected_price_per_quintal=payload.expected_price_per_quintal,
                transport_cost=payload.transport_cost,
                handling_cost=payload.handling_cost,
                other_cost=payload.other_cost,
                gross_value=gross,
                estimated_net_realization=net,
            )
        )
        db.commit()
    reference = None
    if payload.commodity_id and payload.mandi_id:
        ref = db.scalar(
            select(MandiPrice)
            .where(
                MandiPrice.commodity_id == payload.commodity_id,
                MandiPrice.mandi_id == payload.mandi_id,
                MandiPrice.record_type == "daily_reported",
            )
            .order_by(MandiPrice.market_date.desc(), MandiPrice.modal_price.desc().nullslast())
            .limit(1)
        )
        if ref:
            reference = {
                "min_price": num(ref.min_price),
                "max_price": num(ref.max_price),
                "modal_price": num(ref.modal_price),
                "market_date": ref.market_date.isoformat(),
                "price_unit": ref.price_unit,
                "variety": ref.variety,
            }
    return {
        "quantity_entered": float(payload.quantity),
        "unit_entered": payload.unit,
        "quantity_kg": float(payload.quantity if payload.unit == "kg" else payload.quantity * 100),
        "quantity_quintals": float(qty_quintals.quantize(Decimal("0.0001"))),
        "expected_price_per_quintal": float(payload.expected_price_per_quintal),
        "gross_selling_value": float(gross),
        "transport_cost": float(payload.transport_cost),
        "handling_cost": float(payload.handling_cost),
        "other_cost": float(payload.other_cost),
        "total_costs": float(costs),
        "estimated_net_proceeds": float(net),
        "reference_latest_price": reference,
        "is_estimate": True,
        "disclaimer": (
            "This is only an estimate based on the price and costs you entered. It is not a guaranteed "
            "sale price or offer. Actual proceeds depend on weight, quality, deductions, mandi fees, "
            "buyer demand and transport conditions."
        ),
    }

