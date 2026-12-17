from __future__ import annotations

import json
import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_full_admin
from app.api.serializers import iso
from app.core.database import get_db
from app.models import ImportBatch, RawImportRecord, User
from app.services.import_service import ImportValidationError, process_dataset_import


router = APIRouter(prefix="/admin/imports", tags=["Administration – Dataset Imports"])


def _batch_payload(batch: ImportBatch) -> dict[str, Any]:
    return {
        "id": str(batch.id),
        "source_id": batch.source_id,
        "source_name": batch.source_name,
        "file_name": batch.file_name,
        "file_type": batch.file_type,
        "file_size_bytes": batch.file_size_bytes,
        "column_mapping": batch.column_mapping or {},
        "status": batch.status,
        "total_rows": batch.total_rows,
        "valid_rows": batch.valid_rows,
        "inserted_rows": batch.inserted_rows,
        "updated_rows": batch.updated_rows,
        "duplicate_rows": batch.duplicate_rows,
        "rejected_rows": batch.rejected_rows,
        "flagged_rows": batch.flagged_rows,
        "summary": batch.summary or {},
        "created_at": iso(batch.created_at),
        "completed_at": iso(batch.completed_at),
    }


@router.post("/upload", status_code=201)
async def upload_dataset(
    file: UploadFile = File(...),
    source_name: str = Form(default="Government Mandi Dataset (CSV Upload)"),
    source_code: str | None = Form(default=None),
    column_mapping_json: str | None = Form(default=None),
    user: User = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    if not file.filename:
        raise HTTPException(status_code=422, detail="File name is required.")
    column_mapping: dict[str, str] | None = None
    if column_mapping_json and column_mapping_json.strip():
        try:
            parsed = json.loads(column_mapping_json)
            if not isinstance(parsed, dict):
                raise ValueError("column_mapping_json must be a JSON object.")
            column_mapping = {str(k): str(v) for k, v in parsed.items() if v}
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=f"Invalid column_mapping_json: {exc}") from exc

    file_bytes = await file.read()
    try:
        batch = process_dataset_import(
            db,
            file_bytes=file_bytes,
            file_name=file.filename,
            uploaded_by=user,
            source_name=source_name,
            source_code=source_code,
            column_mapping=column_mapping,
        )
    except ImportValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _batch_payload(batch)


@router.get("")
def list_import_batches(
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    total = db.scalar(select(func.count(ImportBatch.id))) or 0
    rows = db.scalars(
        select(ImportBatch)
        .order_by(ImportBatch.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return {"items": [_batch_payload(b) for b in rows], "total": int(total)}


@router.get("/{batch_id}")
def get_import_batch(
    batch_id: uuid.UUID,
    user: User = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    batch = db.get(ImportBatch, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found.")
    return _batch_payload(batch)


@router.get("/{batch_id}/records")
def get_import_batch_records(
    batch_id: uuid.UUID,
    status: str | None = Query(default=None, pattern="^(valid|duplicate|rejected|flagged)$"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(require_full_admin),
    db: Session = Depends(get_db),
):
    batch = db.get(ImportBatch, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found.")
    conditions = [RawImportRecord.batch_id == batch_id]
    if status:
        conditions.append(RawImportRecord.validation_status == status)
    total = db.scalar(select(func.count(RawImportRecord.id)).where(*conditions)) or 0
    rows = db.scalars(
        select(RawImportRecord)
        .where(*conditions)
        .order_by(RawImportRecord.row_number.asc())
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "batch_id": str(batch_id),
        "total": int(total),
        "items": [
            {
                "id": r.id,
                "row_number": r.row_number,
                "validation_status": r.validation_status,
                "validation_errors": r.validation_errors,
                "normalized_price_id": r.normalized_price_id,
                "raw_payload": r.raw_payload,
            }
            for r in rows
        ],
    }
