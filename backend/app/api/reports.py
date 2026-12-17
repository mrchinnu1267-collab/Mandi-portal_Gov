from __future__ import annotations

from pathlib import Path
import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_report_admin, scope_for
from app.core.database import get_db
from app.models import Report, User
from app.schemas import ReportCreate
from app.services.report_service import generate_report, report_payload


router = APIRouter(prefix="/admin/reports", tags=["Administration – Reports"])

MEDIA_TYPES = {
    "csv": "text/csv; charset=utf-8",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pdf": "application/pdf",
}


def _allowed_for_report(user: User, report: Report) -> bool:
    if user.role.name in ("central_admin", "super_admin"):
        return True
    if user.role.name == "state_admin":
        return (
            report.generated_by == user.id
            or (report.parameters or {}).get("state_id") == (
                user.profile.state_id if user.profile else None
            )
        )
    return False


@router.get("")
def list_reports(
    limit: int = Query(default=30, ge=1, le=100),
    user: User = Depends(require_report_admin),
    db: Session = Depends(get_db),
):
    stmt = select(Report).order_by(Report.created_at.desc()).limit(limit)
    if user.role.name == "state_admin":
        profile = user.profile
        state_id = profile.state_id if profile else None
        reports = db.scalars(stmt).all()
        reports = [r for r in reports if _allowed_for_report(user, r)]
    else:
        reports = db.scalars(stmt).all()
    return {"items": [report_payload(report) for report in reports]}


@router.post("", status_code=201)
def create_report(
    payload: ReportCreate,
    user: User = Depends(require_report_admin),
    db: Session = Depends(get_db),
):
    report = generate_report(db, user, payload.model_dump(), scope_for(user))
    return report_payload(report)


@router.get("/{report_id}/download")
def download_report(
    report_id: uuid.UUID,
    user: User = Depends(require_report_admin),
    db: Session = Depends(get_db),
):
    report = db.get(Report, report_id)
    if not report or not _allowed_for_report(user, report):
        raise HTTPException(status_code=404, detail="Report not found or not accessible to your account.")
    path = Path(report.file_path).resolve()
    if not path.is_file():
        raise HTTPException(status_code=410, detail="The generated report file is no longer available. Please regenerate it.")
    safe_title = re.sub(r"[^A-Za-z0-9_-]+", "-", report.title).strip("-") or "bharat-mandi-report"
    filename = f"{safe_title}-{report.created_at.strftime('%Y%m%d') if report.created_at else 'report'}.{report.format}"
    return FileResponse(
        path=str(path),
        media_type=MEDIA_TYPES.get(report.format, "application/octet-stream"),
        filename=filename,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )

