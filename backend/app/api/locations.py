from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import District, Mandi, MandiPrice, State


router = APIRouter(prefix="/locations", tags=["Locations"])


@router.get("/states")
def list_states(db: Session = Depends(get_db)):
    states = db.scalars(select(State).order_by(State.name)).all()
    district_counts = dict(
        db.execute(select(District.state_id, func.count(District.id)).group_by(District.state_id)).all()
    )
    mandi_counts = dict(
        db.execute(select(Mandi.state_id, func.count(Mandi.id)).group_by(Mandi.state_id)).all()
    )
    latest_date = db.scalar(select(func.max(MandiPrice.market_date)))
    reporting_counts: dict[int, int] = {}
    if latest_date:
        reporting_counts = dict(
            db.execute(
                select(MandiPrice.state_id, func.count(func.distinct(MandiPrice.mandi_id)))
                .where(MandiPrice.market_date == latest_date)
                .group_by(MandiPrice.state_id)
            ).all()
        )
    return {
        "items": [
            {
                "id": s.id,
                "name": s.name,
                "is_ut": s.is_ut,
                "districts_count": district_counts.get(s.id, 0),
                "mandis_count": mandi_counts.get(s.id, 0),
                "reporting_mandis_latest": reporting_counts.get(s.id, 0),
            }
            for s in states
        ],
        "latest_market_date": latest_date.isoformat() if latest_date else None,
    }


@router.get("/districts")
def list_districts(
    state_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
):
    stmt = select(District)
    if state_id:
        stmt = stmt.where(District.state_id == state_id)
    districts = db.scalars(stmt.order_by(District.name)).all()
    counts = dict(
        db.execute(
            select(Mandi.district_id, func.count(Mandi.id))
            .where(Mandi.district_id.in_([d.id for d in districts]))
            .group_by(Mandi.district_id)
        ).all()
    ) if districts else {}
    return {
        "items": [
            {
                "id": d.id,
                "name": d.name,
                "state_id": d.state_id,
                "mandis_count": counts.get(d.id, 0),
            }
            for d in districts
        ]
    }


@router.get("/districts/{district_id}/mandis")
def district_mandis(district_id: int, db: Session = Depends(get_db)):
    district = db.get(District, district_id)
    if not district:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="District not found.")
    mandis = db.scalars(
        select(Mandi).where(Mandi.district_id == district_id).order_by(Mandi.name)
    ).all()
    return {
        "district_id": district_id,
        "items": [
            {
                "id": m.id,
                "name": m.name,
                "has_coordinates": m.latitude is not None and m.longitude is not None,
            }
            for m in mandis
        ],
    }

