from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import (
    enforce_scope,
    require_admin,
    require_full_admin,
    require_report_admin,
    require_roles,
    scope_for,
)
from app.api.serializers import iso, mandi_payload, num
from app.core.config import get_settings
from app.core.database import get_db
from app.models import (
    AdministrativeAction,
    Commodity,
    DataSource,
    District,
    Mandi,
    MandiPrice,
    PriceCorrection,
    Role,
    State,
    SynchronizationLog,
    User,
)
from app.schemas.requests import (
    CommodityCreate,
    CorrectionCreate,
    CorrectionReview,
    DataSourceCreate,
    MandiCreate,
    MandiUpdate,
    PriceReviewRequest,
    UserAdminUpdate,
)
from app.services.analytics_service import build_overview, scope_conditions
from app.services.normalization import normalize_name
from app.services.report_service import report_payload
from app.services.sync_service import run_ogd_sync
from app.models.entities import FULL_ADMIN_ROLES


router = APIRouter(prefix="/admin", tags=["Administration"])


def _sync_log_payload(log: SynchronizationLog, source_code: str | None = None) -> dict[str, Any]:
    return {
        "id": log.id,
        "source_id": log.source_id,
        "source_code": source_code,
        "status": log.status,
        "started_at": iso(log.started_at),
        "finished_at": iso(log.finished_at),
        "duration_seconds": (
            round((log.finished_at - log.started_at).total_seconds(), 1)
            if log.finished_at and log.started_at
            else None
        ),
        "records_fetched": log.records_fetched,
        "records_accepted": log.records_accepted,
        "records_rejected": log.records_rejected,
        "inserted": log.inserted,
        "updated": log.updated,
        "duplicates_skipped": log.duplicates_skipped,
        "pages_fetched": log.pages_fetched,
        "retry_count": log.retry_count,
        "error_message": log.error_message,
        "details": log.details or {},
    }


def _price_scope_ok(price: MandiPrice, scope: dict[str, int | None]) -> bool:
    for field in ("state_id", "district_id", "mandi_id"):
        if scope.get(field) is not None and getattr(price, field) != scope[field]:
            return False
    return True


@router.get("/dashboard")
def admin_dashboard(user: User = Depends(require_admin), db: Session = Depends(get_db)):
    scope = scope_for(user)
    overview = build_overview(db, scope)
    runs = db.execute(
        select(SynchronizationLog, DataSource.code)
        .join(DataSource, DataSource.id == SynchronizationLog.source_id)
        .order_by(SynchronizationLog.started_at.desc(), SynchronizationLog.id.desc())
        .limit(8)
    ).all()
    sources = {s["code"]: s for s in overview["data_sources"]}
    return {
        **overview,
        "admin_scope": scope,
        "admin_role": user.role.name,
        "is_national_scope": not any(scope.values()),
        "recent_sync_runs": [_sync_log_payload(log, code) for log, code in runs],
        "can_trigger_national_sync": user.role.name in FULL_ADMIN_ROLES,
        "can_generate_reports": user.role.name in ("state_admin", "central_admin", "super_admin"),
        "data_quality": _data_quality(db, scope)[0],
    }


@router.get("/sync/runs")
def sync_runs(
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(SynchronizationLog, DataSource.code)
        .join(DataSource, DataSource.id == SynchronizationLog.source_id)
        .order_by(SynchronizationLog.started_at.desc(), SynchronizationLog.id.desc())
        .limit(limit)
    ).all()
    return {"items": [_sync_log_payload(log, code) for log, code in rows]}


@router.get("/sync/status")
def sync_status(user: User = Depends(require_admin), db: Session = Depends(get_db)):
    settings = get_settings()
    source = db.scalar(select(DataSource).where(DataSource.code == "OGD_MANDI_DAILY"))
    logs = []
    if source:
        logs = db.scalars(
            select(SynchronizationLog)
            .where(SynchronizationLog.source_id == source.id)
            .order_by(SynchronizationLog.started_at.desc(), SynchronizationLog.id.desc())
            .limit(10)
        ).all()
    overview = build_overview(db, scope_for(user))
    return {
        "provider": {
            "code": "OGD_MANDI_DAILY",
            "resource_id": settings.ogd_resource_id,
            "api_key_configured": bool(settings.ogd_api_key),
            "dataset_url": "https://www.data.gov.in/catalog/current-daily-price-various-commodities-various-markets-mandi",
            "primary_source_status": "verified_live" if logs and any(l.status in ("success", "partial") for l in logs) else "not_yet_synced",
        },
        "scheduler": {
            "enabled": settings.enable_scheduler,
            "schedule": f"{settings.scheduler_hour_ist:02d}:{settings.scheduler_minute_ist:02d} IST daily (when ENABLE_SCHEDULER=true)",
            "note": "Production can also trigger `python -m app.tasks.sync_cli` from a managed cron job.",
        },
        "latest_runs": [_sync_log_payload(log, "OGD_MANDI_DAILY") for log in logs],
        "data_sources": overview["data_sources"],
        "can_trigger": user.role.name in FULL_ADMIN_ROLES,
    }


@router.post("/sync", status_code=201)
def trigger_sync(user: User = Depends(require_full_admin), db: Session = Depends(get_db)):
    log = run_ogd_sync(db, initiated_by=user.id)
    payload = _sync_log_payload(log, "OGD_MANDI_DAILY")
    if log.status == "failed":
        raise HTTPException(
            status_code=502,
            detail={
                "code": "sync_failed",
                "message": "The government data synchronization failed and was recorded for retry.",
                "details": payload,
            },
        )
    return payload


def _data_quality(db: Session, scope: dict[str, int | None]) -> tuple[dict[str, Any], int]:
    price_conditions = [MandiPrice.record_type == "daily_reported"] + scope_conditions(MandiPrice, scope)
    mandi_conditions = [Mandi.is_active.is_(True)] + scope_conditions(Mandi, scope)
    invalid_conditions = [
        or_(
            MandiPrice.min_price <= 0,
            MandiPrice.max_price <= 0,
            MandiPrice.modal_price <= 0,
            MandiPrice.min_price > MandiPrice.max_price,
            MandiPrice.modal_price < MandiPrice.min_price,
            MandiPrice.modal_price > MandiPrice.max_price,
        )
    ]
    invalid_count = db.scalar(
        select(func.count(MandiPrice.id)).where(*price_conditions, *invalid_conditions)
    ) or 0
    missing_coords = db.scalar(
        select(func.count(Mandi.id)).where(*mandi_conditions, Mandi.latitude.is_(None))
    ) or 0
    master_mandis = db.scalar(select(func.count(Mandi.id)).where(*mandi_conditions)) or 0
    total_prices = db.scalar(select(func.count(MandiPrice.id)).where(*price_conditions)) or 0
    missing_arrival = db.scalar(
        select(func.count(MandiPrice.id)).where(*price_conditions, MandiPrice.arrival_qty.is_(None))
    ) or 0
    pending_conditions = [PriceCorrection.status == "pending"]
    if scope.get("state_id") or scope.get("district_id") or scope.get("mandi_id"):
        pending_conditions += scope_conditions(MandiPrice, scope)
    pending_corrections = db.scalar(
        select(func.count(PriceCorrection.id))
        .join(MandiPrice, MandiPrice.id == PriceCorrection.price_id)
        .where(*pending_conditions)
    ) or 0
    latest_log = db.scalar(
        select(SynchronizationLog).order_by(SynchronizationLog.started_at.desc(), SynchronizationLog.id.desc()).limit(1)
    )
    seven_days_ago = datetime.now(timezone.utc) - timedelta(days=7)
    failures_7d = db.scalar(
        select(func.count(SynchronizationLog.id)).where(
            SynchronizationLog.status == "failed", SynchronizationLog.started_at >= seven_days_ago
        )
    ) or 0
    duplicates_subq = (
        select(func.count().label("n"))
        .select_from(MandiPrice)
        .where(*price_conditions)
        .group_by(
            MandiPrice.mandi_id,
            MandiPrice.commodity_id,
            MandiPrice.variety,
            MandiPrice.grade,
            MandiPrice.market_date,
            MandiPrice.source_id,
            MandiPrice.record_type,
        )
        .having(func.count() > 1)
        .subquery()
    )
    duplicate_groups = db.scalar(select(func.count()).select_from(duplicates_subq)) or 0
    missing_unit = db.scalar(
        select(func.count(MandiPrice.id)).where(*price_conditions, MandiPrice.price_unit == "")
    ) or 0
    source_counts = db.execute(
        select(DataSource.code, func.count(MandiPrice.id))
        .join(MandiPrice, MandiPrice.source_id == DataSource.id)
        .where(*price_conditions)
        .group_by(DataSource.code)
    ).all()
    checks = [
        {
            "id": "invalid_prices",
            "label": "Price ordering and positivity",
            "status": "pass" if invalid_count == 0 else "fail",
            "detail": f"{invalid_count} of {total_prices:,} daily records fail validation.",
        },
        {
            "id": "duplicates",
            "label": "Duplicate observation keys",
            "status": "pass" if duplicate_groups == 0 else "fail",
            "detail": f"{duplicate_groups} duplicate observation groups found for the current daily feed.",
        },
        {
            "id": "geocoding",
            "label": "Mandi coordinates for nearby discovery",
            "status": "pass" if master_mandis and missing_coords == 0 else "warn",
            "detail": f"{missing_coords:,} of {master_mandis:,} active mandis lack stored coordinates. Ungeocoded mandis are excluded from nearby results.",
        },
        {
            "id": "sync_failures",
            "label": "Synchronization failures (last 7 days)",
            "status": "pass" if failures_7d == 0 else "warn",
            "detail": f"{failures_7d} failed synchronization runs in the last seven days."
            + (f" Latest: {latest_log.error_message}" if latest_log and latest_log.error_message else ""),
        },
        {
            "id": "arrivals",
            "label": "Arrival quantity availability",
            "status": "info" if missing_arrival == total_prices and total_prices else "pass",
            "detail": f"{missing_arrival:,} of {total_prices:,} daily records have no arrival quantity. The verified OGD feed does not publish arrivals; blank is not zero.",
        },
        {
            "id": "corrections",
            "label": "Pending correction reviews",
            "status": "info" if pending_corrections else "pass",
            "detail": f"{pending_corrections} pending correction request(s). Original official records are never overwritten.",
        },
    ]
    return (
        {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "checks": checks,
            "metrics": {
                "daily_price_records": int(total_prices),
                "invalid_price_records": int(invalid_count),
                "duplicate_observation_groups": int(duplicate_groups),
                "active_master_mandis": int(master_mandis),
                "mandis_missing_coordinates": int(missing_coords),
                "records_missing_arrival_qty": int(missing_arrival),
                "records_missing_price_unit": int(missing_unit),
                "pending_corrections": int(pending_corrections),
                "sync_failures_last_7_days": int(failures_7d),
                "records_by_source": {row[0]: int(row[1]) for row in source_counts},
            },
            "latest_sync": _sync_log_payload(latest_log) if latest_log else None,
        },
        int(total_prices),
    )


@router.get("/data-quality")
def data_quality(user: User = Depends(require_admin), db: Session = Depends(get_db)):
    scope = scope_for(user)
    payload, _ = _data_quality(db, scope)
    payload["admin_scope"] = scope
    return payload


def _correction_payload(db: Session, correction: PriceCorrection) -> dict[str, Any]:
    price = db.get(MandiPrice, correction.price_id)
    mandi = db.get(Mandi, price.mandi_id) if price else None
    commodity = db.get(Commodity, price.commodity_id) if price else None
    submitter = db.get(User, correction.submitted_by)
    reviewer = db.get(User, correction.reviewed_by) if correction.reviewed_by else None
    return {
        "id": correction.id,
        "price_id": correction.price_id,
        "status": correction.status,
        "reason": correction.reason,
        "proposed_min_price": num(correction.proposed_min_price),
        "proposed_max_price": num(correction.proposed_max_price),
        "proposed_modal_price": num(correction.proposed_modal_price),
        "original_min_price": num(price.min_price) if price else None,
        "original_max_price": num(price.max_price) if price else None,
        "original_modal_price": num(price.modal_price) if price else None,
        "original_market_date": price.market_date.isoformat() if price else None,
        "original_variety": price.variety if price else None,
        "original_review_status": price.review_status if price else None,
        "mandi_id": price.mandi_id if price else None,
        "mandi_name": mandi.name if mandi else None,
        "commodity_id": price.commodity_id if price else None,
        "commodity_name": commodity.name if commodity else None,
        "submitted_by_name": submitter.full_name if submitter else None,
        "submitted_by_email": submitter.email if submitter else None,
        "reviewed_by_name": reviewer.full_name if reviewer else None,
        "reviewed_at": iso(correction.reviewed_at),
        "review_note": correction.review_note,
        "created_at": iso(correction.created_at),
        "applied_to_original": False,
    }


@router.get("/corrections")
def list_corrections(
    status: str | None = Query(default=None, pattern="^(pending|approved|rejected)$"),
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    scope = scope_for(user)
    stmt = select(PriceCorrection).join(MandiPrice, MandiPrice.id == PriceCorrection.price_id)
    conditions = scope_conditions(MandiPrice, scope)
    if status:
        conditions.append(PriceCorrection.status == status)
    rows = db.scalars(
        stmt.where(*conditions)
        .order_by(PriceCorrection.status.asc(), PriceCorrection.created_at.desc())
        .limit(200)
    ).all()
    return {"items": [_correction_payload(db, row) for row in rows], "total": len(rows)}


@router.post("/prices/{price_id}/corrections", status_code=201)
def submit_correction(
    price_id: int,
    payload: CorrectionCreate,
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    price = db.get(MandiPrice, price_id)
    if not price:
        raise HTTPException(status_code=404, detail="Price record not found.")
    scope = scope_for(user)
    if not _price_scope_ok(price, scope):
        raise HTTPException(status_code=403, detail="This price record is outside your assigned scope.")
    existing = db.scalar(
        select(PriceCorrection.id).where(
            PriceCorrection.price_id == price_id, PriceCorrection.status == "pending"
        )
    )
    if existing:
        raise HTTPException(status_code=409, detail="A pending correction already exists for this record.")
    correction = PriceCorrection(
        price_id=price_id,
        proposed_min_price=payload.proposed_min_price,
        proposed_max_price=payload.proposed_max_price,
        proposed_modal_price=payload.proposed_modal_price,
        reason=payload.reason,
        submitted_by=user.id,
    )
    db.add(correction)
    db.flush()
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="price_correction_requested",
            entity_type="mandi_price",
            entity_id=str(price_id),
            summary=f"Submitted correction request #{correction.id} for review; original source record unchanged.",
            before_data={
                "min_price": num(price.min_price),
                "max_price": num(price.max_price),
                "modal_price": num(price.modal_price),
                "market_date": price.market_date.isoformat(),
            },
            after_data={
                "proposed_min_price": num(payload.proposed_min_price),
                "proposed_max_price": num(payload.proposed_max_price),
                "proposed_modal_price": num(payload.proposed_modal_price),
                "correction_id": correction.id,
                "applied_to_original": False,
            },
            reason=payload.reason,
        )
    )
    db.commit()
    db.refresh(correction)
    return _correction_payload(db, correction)


@router.post("/corrections/{correction_id}/review")
def review_correction(
    correction_id: int,
    payload: CorrectionReview,
    user: User = Depends(require_report_admin),
    db: Session = Depends(get_db),
):
    correction = db.get(PriceCorrection, correction_id)
    if not correction:
        raise HTTPException(status_code=404, detail="Correction request not found.")
    if correction.status != "pending":
        raise HTTPException(status_code=409, detail="This correction request has already been reviewed.")
    price = db.get(MandiPrice, correction.price_id)
    scope = scope_for(user)
    if not price or not _price_scope_ok(price, scope):
        raise HTTPException(status_code=403, detail="This correction request is outside your assigned scope.")
    correction.status = payload.decision
    correction.reviewed_by = user.id
    correction.reviewed_at = datetime.now(timezone.utc)
    correction.review_note = payload.review_note
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type=f"price_correction_{payload.decision}",
            entity_type="price_correction",
            entity_id=str(correction.id),
            summary=(
                f"{payload.decision.title()} correction request #{correction.id}. "
                "Original official price values remain unchanged in this MVP."
            ),
            before_data={"status": "pending", "original_price_id": correction.price_id},
            after_data={"status": correction.status, "applied_to_original": False},
            reason=payload.review_note,
        )
    )
    db.commit()
    db.refresh(correction)
    return _correction_payload(db, correction)


@router.post("/mandis", status_code=201)
def create_mandi(
    payload: MandiCreate,
    user: User = Depends(require_roles("state_admin", "central_admin", "super_admin")),
    db: Session = Depends(get_db),
):
    scope = scope_for(user)
    enforce_scope(scope, state_id=payload.state_id, district_id=payload.district_id)
    state = db.get(State, payload.state_id)
    district = db.get(District, payload.district_id)
    if not state or not district:
        raise HTTPException(status_code=404, detail="Selected state or district was not found.")
    if district.state_id != state.id:
        raise HTTPException(status_code=422, detail="Selected district does not belong to that state.")
    norm = normalize_name(payload.name)
    if db.scalar(
        select(Mandi.id).where(Mandi.district_id == district.id, Mandi.normalized_name == norm)
    ):
        raise HTTPException(status_code=409, detail="A mandi with this name already exists in the district.")
    mandi = Mandi(
        name=payload.name.strip(),
        normalized_name=norm,
        state_id=state.id,
        district_id=district.id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        geocode_source="admin_provided" if payload.latitude is not None else None,
        geocode_label="Administrator-entered coordinates" if payload.latitude is not None else None,
        is_active=payload.is_active,
    )
    db.add(mandi)
    db.flush()
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="mandi_created",
            entity_type="mandi",
            entity_id=str(mandi.id),
            summary=f"Created mandi master record '{mandi.name}' in {district.name}, {state.name}.",
            after_data={"name": mandi.name, "state_id": state.id, "district_id": district.id},
        )
    )
    db.commit()
    db.refresh(mandi)
    return mandi_payload(db, mandi)


@router.patch("/mandis/{mandi_id}")
def update_mandi(
    mandi_id: int,
    payload: MandiUpdate,
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    mandi = db.get(Mandi, mandi_id)
    if not mandi:
        raise HTTPException(status_code=404, detail="Mandi not found.")
    scope = scope_for(user)
    enforce_scope(scope, state_id=mandi.state_id, district_id=mandi.district_id, mandi_id=mandi.id)
    before = {
        "name": mandi.name,
        "latitude": num(mandi.latitude),
        "longitude": num(mandi.longitude),
        "is_active": mandi.is_active,
    }
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        norm = normalize_name(data["name"])
        duplicate = db.scalar(
            select(Mandi.id).where(
                Mandi.district_id == mandi.district_id,
                Mandi.normalized_name == norm,
                Mandi.id != mandi.id,
            )
        )
        if duplicate:
            raise HTTPException(status_code=409, detail="A mandi with this name already exists in the district.")
        mandi.name = data["name"].strip()
        mandi.normalized_name = norm
    if "is_active" in data and data["is_active"] is not None:
        mandi.is_active = bool(data["is_active"])
    coord_fields = {"latitude", "longitude"}
    if coord_fields & set(data.keys()):
        lat = data.get("latitude", mandi.latitude)
        lon = data.get("longitude", mandi.longitude)
        if (lat is None) != (lon is None):
            raise HTTPException(status_code=422, detail="Latitude and longitude must be provided together.")
        mandi.latitude = lat
        mandi.longitude = lon
        if lat is not None:
            mandi.geocode_source = "admin_provided"
            mandi.geocode_label = "Administrator-entered coordinates"
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="mandi_updated",
            entity_type="mandi",
            entity_id=str(mandi.id),
            summary=f"Updated mandi master record '{mandi.name}'.",
            before_data=before,
            after_data={
                "name": mandi.name,
                "latitude": num(mandi.latitude),
                "longitude": num(mandi.longitude),
                "is_active": mandi.is_active,
            },
        )
    )
    db.commit()
    db.refresh(mandi)
    return mandi_payload(db, mandi)


@router.get("/audit-actions")
def audit_actions(
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if user.role.name not in FULL_ADMIN_ROLES:
        raise HTTPException(status_code=403, detail="Full audit log access is limited to central/super administrators.")
    rows = db.execute(
        select(AdministrativeAction, User.full_name, User.email)
        .join(User, User.id == AdministrativeAction.actor_user_id)
        .order_by(AdministrativeAction.created_at.desc(), AdministrativeAction.id.desc())
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": action.id,
                "actor_name": name,
                "actor_email": email,
                "action_type": action.action_type,
                "entity_type": action.entity_type,
                "entity_id": action.entity_id,
                "summary": action.summary,
                "before_data": action.before_data,
                "after_data": action.after_data,
                "reason": action.reason,
                "created_at": iso(action.created_at),
            }
            for action, name, email in rows
        ],
        "total": len(rows),
    }


@router.get("/users")
def list_users(
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    rows = db.scalars(select(User).order_by(User.created_at.desc()).limit(limit)).all()
    return {
        "items": [
            {
                "id": str(u.id),
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role.name if u.role else None,
                "is_active": u.is_active,
                "last_login_at": iso(u.last_login_at),
                "created_at": iso(u.created_at),
            }
            for u in rows
        ],
        "total": len(rows),
    }


@router.patch("/users/{target_user_id}")
def update_user_admin(
    target_user_id: str,
    payload: UserAdminUpdate,
    user: User = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    import uuid as _uuid

    try:
        uid = _uuid.UUID(target_user_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid user ID.") from exc
    target = db.get(User, uid)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    before = {"role": target.role.name if target.role else None, "is_active": target.is_active}
    if payload.role is not None:
        role_obj = db.scalar(select(Role).where(Role.name == payload.role))
        if not role_obj:
            raise HTTPException(status_code=404, detail="Role not found.")
        target.role_id = role_obj.id
    if payload.is_active is not None:
        if target.id == user.id and payload.is_active is False:
            raise HTTPException(status_code=422, detail="You cannot deactivate your own account.")
        target.is_active = payload.is_active
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="user_updated",
            entity_type="user",
            entity_id=str(target.id),
            summary=f"Updated user {target.email}.",
            before_data=before,
            after_data={"role": payload.role or before["role"], "is_active": target.is_active},
        )
    )
    db.commit()
    db.refresh(target)
    return {
        "id": str(target.id),
        "email": target.email,
        "full_name": target.full_name,
        "role": target.role.name if target.role else None,
        "is_active": target.is_active,
    }


@router.get("/sources")
def list_sources(user: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.scalars(select(DataSource).order_by(DataSource.id)).all()
    return {
        "items": [
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "organization": s.organization,
                "source_url": s.source_url,
                "license_name": s.license_name,
                "is_official": s.is_official,
                "is_active": s.is_active,
                "last_sync_at": iso(s.last_sync_at),
                "last_success_at": iso(s.last_success_at),
            }
            for s in rows
        ]
    }


@router.post("/sources", status_code=201)
def create_source(
    payload: DataSourceCreate,
    user: User = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().upper().replace(" ", "_")
    if db.scalar(select(DataSource.id).where(DataSource.code == code)):
        raise HTTPException(status_code=409, detail="A data source with this code already exists.")
    src = DataSource(
        code=code,
        name=payload.name,
        organization=payload.organization,
        source_url=payload.source_url,
        license_name=payload.license_name,
        description=payload.description,
        is_official=True,
        is_active=True,
    )
    db.add(src)
    db.flush()
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="data_source_created",
            entity_type="data_source",
            entity_id=str(src.id),
            summary=f"Added data source {src.code} ({src.name}).",
        )
    )
    db.commit()
    db.refresh(src)
    return {"id": src.id, "code": src.code, "name": src.name, "organization": src.organization}


@router.post("/commodities", status_code=201)
def create_commodity(
    payload: CommodityCreate,
    user: User = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    norm = normalize_name(payload.name)
    if db.scalar(select(Commodity.id).where(Commodity.normalized_name == norm)):
        raise HTTPException(status_code=409, detail="Commodity already exists.")
    c = Commodity(
        name=payload.name,
        normalized_name=norm,
        commodity_group=payload.commodity_group,
        is_active=True,
    )
    db.add(c)
    db.flush()
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="commodity_created",
            entity_type="commodity",
            entity_id=str(c.id),
            summary=f"Created commodity '{c.name}'.",
        )
    )
    db.commit()
    db.refresh(c)
    return {"id": c.id, "name": c.name, "commodity_group": c.commodity_group}


@router.patch("/prices/{price_id}/review")
def review_price_record(
    price_id: int,
    payload: PriceReviewRequest,
    user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    price = db.get(MandiPrice, price_id)
    if not price:
        raise HTTPException(status_code=404, detail="Price record not found.")
    enforce_scope(user, state_id=price.state_id, district_id=price.district_id, mandi_id=price.mandi_id)
    before = {"review_status": price.review_status}
    price.review_status = payload.review_status
    db.add(
        AdministrativeAction(
            actor_user_id=user.id,
            action_type="price_record_reviewed",
            entity_type="mandi_price",
            entity_id=str(price.id),
            summary=f"Marked price record #{price.id} as {payload.review_status}.",
            before_data=before,
            after_data={"review_status": price.review_status},
            reason=payload.note or None,
        )
    )
    db.commit()
    return {"id": price.id, "review_status": price.review_status}

