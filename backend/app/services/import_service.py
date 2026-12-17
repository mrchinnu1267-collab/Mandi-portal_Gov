from __future__ import annotations

import csv
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
import io
from pathlib import Path, PurePosixPath
import statistics
from typing import Any
import uuid
import zipfile

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AdministrativeAction,
    DataSource,
    ImportBatch,
    MandiPrice,
    MarketArrival,
    PriceHistory,
    RawImportRecord,
    User,
)
from app.models.entities import utcnow
from app.services.alert_service import evaluate_alerts
from app.services.normalization import (
    canonical_state,
    clean_text,
    normalize_name,
    parse_date_flexible,
    parse_price,
    stable_key,
)
from app.services.sync_service import _MasterCaches


MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB
MAX_ZIP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50 MB

DEFAULT_COLUMN_ALIASES: dict[str, tuple[str, ...]] = {
    "state": ("state", "state_name", "statename", "state name"),
    "district": ("district", "district_name", "districtname", "district name"),
    "market": ("market", "mandi", "mandi_name", "market_name", "apmc", "market name"),
    "commodity": ("commodity", "commodity_name", "crop", "commodity name"),
    "variety": ("variety", "commodity_variety"),
    "grade": ("grade", "quality"),
    "market_date": (
        "market_date",
        "arrival_date",
        "price_date",
        "date",
        "observation_date",
        "reported_date",
    ),
    "min_price": ("min_price", "min price", "minimum_price", "min price (rs./quintal)", "minprice"),
    "max_price": ("max_price", "max price", "maximum_price", "max price (rs./quintal)", "maxprice"),
    "modal_price": (
        "modal_price",
        "modal price",
        "modal price (rs./quintal)",
        "modalprice",
        "price",
    ),
    "price_unit": ("price_unit", "unit", "unit_of_price", "price unit"),
    "arrival_qty": ("arrival_qty", "arrival", "arrivals", "arrival_quantity", "arrival quantity"),
    "arrival_unit": ("arrival_unit", "arrival unit"),
}


class ImportValidationError(ValueError):
    pass


def _resolve_unit_multiplier(raw_unit: str | None) -> tuple[Decimal | None, str]:
    text = clean_text(raw_unit, 60).lower()
    if not text or "quintal" in text or "qtl" in text:
        return Decimal("1"), "INR/quintal"
    if "kg" in text or "kilogram" in text:
        return Decimal("100"), "INR/quintal"
    if "ton" in text or "mt" in text:
        return Decimal("0.1"), "INR/quintal"
    return None, text


def _build_header_map(
    headers: list[str], custom_mapping: dict[str, str] | None = None
) -> dict[str, str]:
    normalized_headers = {h.strip().lower(): h for h in headers if h and h.strip()}
    resolved: dict[str, str] = {}
    if custom_mapping:
        for canonical, col_name in custom_mapping.items():
            if col_name and col_name in headers:
                resolved[canonical] = col_name
            elif col_name and col_name.strip().lower() in normalized_headers:
                resolved[canonical] = normalized_headers[col_name.strip().lower()]

    for canonical, aliases in DEFAULT_COLUMN_ALIASES.items():
        if canonical in resolved:
            continue
        for alias in aliases:
            if alias in normalized_headers:
                resolved[canonical] = normalized_headers[alias]
                break
    return resolved


def _extract_csv_streams(
    file_bytes: bytes, file_name: str
) -> tuple[str, list[tuple[str, str]]]:
    if len(file_bytes) == 0:
        raise ImportValidationError("Uploaded file is empty.")
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise ImportValidationError("Uploaded file exceeds the 15 MB limit.")

    suffix = Path(file_name).suffix.lower()
    if suffix == ".csv":
        try:
            text = file_bytes.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = file_bytes.decode("latin-1")
        return "csv", [(file_name, text)]

    if suffix == ".zip":
        try:
            zf = zipfile.ZipFile(io.BytesIO(file_bytes))
        except zipfile.BadZipFile as exc:
            raise ImportValidationError("Uploaded ZIP archive is invalid or corrupted.") from exc

        streams: list[tuple[str, str]] = []
        total_uncompressed = 0
        with zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                member_path = PurePosixPath(info.filename.replace("\\", "/"))
                if member_path.is_absolute() or ".." in member_path.parts:
                    raise ImportValidationError("ZIP archive contains an unsafe file path.")
                if member_path.suffix.lower() != ".csv":
                    continue
                total_uncompressed += info.file_size
                if total_uncompressed > MAX_ZIP_UNCOMPRESSED_BYTES:
                    raise ImportValidationError("Uncompressed CSV size in ZIP exceeds 50 MB.")
                raw = zf.read(info.filename)
                try:
                    text = raw.decode("utf-8-sig")
                except UnicodeDecodeError:
                    text = raw.decode("latin-1")
                streams.append((info.filename, text))
        if not streams:
            raise ImportValidationError("ZIP archive does not contain any CSV files.")
        return "zip", streams

    raise ImportValidationError("Only .csv and .zip files are supported.")


def _get_or_create_source(
    db: Session, *, source_name: str, source_code: str | None = None
) -> DataSource:
    clean_name = clean_text(source_name, 200) or "Manual Government Dataset Upload"
    code = clean_text(source_code, 60) if source_code else f"CSV_{normalize_name(clean_name).replace(' ', '_').upper()[:40]}"
    if not code or code == "CSV_":
        code = "MANUAL_GOV_CSV"
    source = db.scalar(select(DataSource).where(DataSource.code == code))
    if not source:
        source = DataSource(
            code=code,
            name=clean_name,
            organization="Uploaded Dataset Source",
            source_url="https://agmarknet.gov.in/",
            license_name="Government Open Data / Controlled Upload",
            description="Controlled CSV/ZIP dataset uploaded by authorized administrator.",
            is_official=True,
            is_active=True,
        )
        db.add(source)
        db.flush()
    return source


def process_dataset_import(
    db: Session,
    *,
    file_bytes: bytes,
    file_name: str,
    uploaded_by: User,
    source_name: str = "Government Mandi Dataset (CSV Upload)",
    source_code: str | None = None,
    column_mapping: dict[str, str] | None = None,
) -> ImportBatch:
    file_type, csv_streams = _extract_csv_streams(file_bytes, file_name)
    source = _get_or_create_source(db, source_name=source_name, source_code=source_code)

    batch = ImportBatch(
        source_id=source.id,
        source_name=source.name,
        file_name=clean_text(file_name, 260),
        file_type=file_type,
        file_size_bytes=len(file_bytes),
        column_mapping=column_mapping or {},
        status="processing",
        uploaded_by=uploaded_by.id,
    )
    db.add(batch)
    db.flush()

    caches = _MasterCaches(db)
    existing_prices = {
        (
            p.mandi_id,
            p.commodity_id,
            p.variety,
            p.grade,
            p.market_date,
            p.record_type,
        ): p
        for p in db.scalars(select(MandiPrice).where(MandiPrice.source_id == source.id)).all()
    }
    existing_history = {
        h.source_record_key: h
        for h in db.scalars(select(PriceHistory).where(PriceHistory.source_id == source.id)).all()
    }

    # Build commodity medians from existing prices for outlier screening
    commodity_medians: dict[int, Decimal] = {}
    price_samples: dict[int, list[float]] = {}
    for p in db.scalars(
        select(MandiPrice).where(MandiPrice.modal_price.is_not(None)).limit(5000)
    ).all():
        price_samples.setdefault(p.commodity_id, []).append(float(p.modal_price))
    for cid, vals in price_samples.items():
        if len(vals) >= 5:
            commodity_medians[cid] = Decimal(str(round(statistics.median(vals), 2)))

    seen_in_batch: set[tuple] = set()
    global_row_num = 0
    today_plus_buffer = date.today() + timedelta(days=7)
    error_counts: dict[str, int] = {}
    raw_records_to_add: list[RawImportRecord] = []

    for member_name, csv_text in csv_streams:
        reader = csv.DictReader(io.StringIO(csv_text))
        if not reader.fieldnames:
            raise ImportValidationError(f"CSV '{member_name}' has no header row.")
        header_map = _build_header_map(list(reader.fieldnames), column_mapping)
        required_cols = ("state", "district", "market", "commodity", "market_date")
        missing_cols = [c for c in required_cols if c not in header_map]
        if missing_cols:
            raise ImportValidationError(
                f"CSV '{member_name}' is missing required column(s): {', '.join(missing_cols)}"
            )
        if not any(k in header_map for k in ("modal_price", "min_price", "max_price")):
            raise ImportValidationError(
                f"CSV '{member_name}' must contain at least one price column (modal_price, min_price, or max_price)."
            )

        for row in reader:
            global_row_num += 1
            batch.total_rows += 1
            errors: list[str] = []
            flags: list[str] = []

            def val(canonical: str) -> str:
                col = header_map.get(canonical)
                return clean_text(row.get(col), 240) if col else ""

            state_raw = val("state")
            district_raw = val("district")
            market_raw = val("market")
            commodity_raw = val("commodity")
            variety_raw = val("variety")
            grade_raw = val("grade")
            date_raw = val("market_date")

            if not all((state_raw, district_raw, market_raw, commodity_raw, date_raw)):
                errors.append("Missing required state, district, market, commodity, or date value.")

            parsed_date: date | None = None
            if date_raw:
                try:
                    parsed_date = parse_date_flexible(date_raw)
                    if parsed_date > today_plus_buffer or parsed_date.year < 2000:
                        errors.append(f"Observation date {parsed_date.isoformat()} is out of valid range.")
                except ValueError:
                    errors.append(f"Unrecognised date format: {date_raw!r}")

            mult, normalized_unit = _resolve_unit_multiplier(val("price_unit"))
            if mult is None:
                errors.append(f"Unsupported price unit: {normalized_unit!r}")

            def parse_norm_price(field_name: str) -> Decimal | None:
                raw_v = val(field_name)
                if not raw_v or raw_v.upper() in ("NR", "NA", "N/A", "-", "NULL", "NONE"):
                    return None
                try:
                    p = parse_price(raw_v)
                except ValueError as exc:
                    errors.append(f"{field_name}: {exc}")
                    return None
                if p is not None and p <= 0:
                    errors.append(f"{field_name} must be positive (got {p}).")
                    return None
                if p is not None and mult is not None:
                    return (p * mult).quantize(Decimal("0.01"))
                return p

            min_p = parse_norm_price("min_price")
            max_p = parse_norm_price("max_price")
            modal_p = parse_norm_price("modal_price")

            if min_p is None and max_p is None and modal_p is None:
                errors.append("At least one valid positive price (min, max, or modal) is required.")
            if min_p is not None and max_p is not None and min_p > max_p:
                errors.append(f"min_price ({min_p}) exceeds max_price ({max_p}).")
            if min_p is not None and max_p is not None and modal_p is not None:
                tol = max(max_p * Decimal("0.01"), Decimal("1"))
                if modal_p < min_p - tol or modal_p > max_p + tol:
                    errors.append(
                        f"modal_price ({modal_p}) is outside min ({min_p}) and max ({max_p}) range."
                    )

            arrival_qty: Decimal | None = None
            arrival_raw = val("arrival_qty")
            if arrival_raw and arrival_raw.upper() not in ("NR", "NA", "N/A", "-", "NULL", "NONE"):
                try:
                    arrival_qty = Decimal(arrival_raw.replace(",", "").strip()).quantize(Decimal("0.01"))
                    if arrival_qty < 0:
                        errors.append("arrival_qty cannot be negative.")
                except (InvalidOperation, ValueError):
                    errors.append(f"Invalid arrival_qty: {arrival_raw!r}")

            if errors:
                batch.rejected_rows += 1
                for e in errors:
                    error_counts[e] = error_counts.get(e, 0) + 1
                raw_records_to_add.append(
                    RawImportRecord(
                        batch_id=batch.id,
                        row_number=global_row_num,
                        raw_payload=dict(row),
                        validation_status="rejected",
                        validation_errors=errors,
                    )
                )
                continue

            assert parsed_date is not None
            batch_key = (
                canonical_state(state_raw),
                normalize_name(district_raw),
                normalize_name(market_raw),
                normalize_name(commodity_raw),
                normalize_name(variety_raw),
                normalize_name(grade_raw),
                parsed_date,
                "daily_reported",
            )
            if batch_key in seen_in_batch:
                batch.duplicate_rows += 1
                raw_records_to_add.append(
                    RawImportRecord(
                        batch_id=batch.id,
                        row_number=global_row_num,
                        raw_payload=dict(row),
                        validation_status="duplicate",
                        validation_errors=["Duplicate observation within uploaded file."],
                    )
                )
                continue
            seen_in_batch.add(batch_key)

            state = caches.state(state_raw)
            district = caches.district(state, district_raw)
            mandi = caches.mandi(state, district, market_raw)
            commodity = caches.commodity(commodity_raw)
            if variety_raw:
                caches.ensure_variety(commodity, variety_raw)

            # Outlier screening (flag instead of rejecting/deleting)
            ref_price = modal_p or max_p or min_p
            median = commodity_medians.get(commodity.id)
            if ref_price is not None:
                if ref_price > Decimal("250000"):
                    flags.append("high_price_outlier_gt_250000")
                elif median and (ref_price > median * Decimal("3") or ref_price < median * Decimal("0.25")):
                    flags.append(f"outlier_vs_commodity_median_{median}")

            obs_key = (
                mandi.id,
                commodity.id,
                variety_raw[:200],
                grade_raw[:120],
                parsed_date,
                "daily_reported",
            )
            rec_key = stable_key(source.id, *obs_key)
            existing = existing_prices.get(obs_key)

            if existing:
                changed = (
                    existing.min_price != min_p
                    or existing.max_price != max_p
                    or existing.modal_price != modal_p
                    or existing.arrival_qty != arrival_qty
                )
                if not changed:
                    batch.duplicate_rows += 1
                    raw_records_to_add.append(
                        RawImportRecord(
                            batch_id=batch.id,
                            row_number=global_row_num,
                            raw_payload=dict(row),
                            validation_status="duplicate",
                            validation_errors=["Matches existing stored observation."],
                            normalized_price_id=existing.id,
                        )
                    )
                    continue
                existing.min_price = min_p
                existing.max_price = max_p
                existing.modal_price = modal_p
                existing.arrival_qty = arrival_qty
                existing.arrival_unit = val("arrival_unit") or existing.arrival_unit
                existing.import_batch_id = batch.id
                existing.validation_flags = flags or None
                existing.review_status = "flagged" if flags else existing.review_status
                existing.last_updated_at = utcnow()
                price_obj = existing
                batch.updated_rows += 1
            else:
                price_obj = MandiPrice(
                    mandi_id=mandi.id,
                    commodity_id=commodity.id,
                    state_id=state.id,
                    district_id=district.id,
                    variety=variety_raw[:200],
                    grade=grade_raw[:120],
                    market_date=parsed_date,
                    min_price=min_p,
                    max_price=max_p,
                    modal_price=modal_p,
                    price_unit="INR/quintal",
                    arrival_qty=arrival_qty,
                    arrival_unit=val("arrival_unit") or ("Tonnes" if arrival_qty is not None else None),
                    source_id=source.id,
                    source_record_id=rec_key,
                    import_batch_id=batch.id,
                    validation_flags=flags or None,
                    record_type="daily_reported",
                    is_original=True,
                    review_status="flagged" if flags else "unreviewed",
                    observed_at=utcnow(),
                    last_updated_at=utcnow(),
                )
                db.add(price_obj)
                db.flush()
                existing_prices[obs_key] = price_obj
                batch.inserted_rows += 1

            # Sync PriceHistory
            hist = existing_history.get(rec_key)
            if hist:
                hist.min_price = min_p
                hist.max_price = max_p
                hist.modal_price = modal_p
            else:
                hist = PriceHistory(
                    mandi_id=mandi.id,
                    commodity_id=commodity.id,
                    state_id=state.id,
                    district_id=district.id,
                    variety=variety_raw[:200],
                    grade=grade_raw[:120],
                    market_date=parsed_date,
                    min_price=min_p,
                    max_price=max_p,
                    modal_price=modal_p,
                    price_unit="INR/quintal",
                    source_id=source.id,
                    source_record_key=rec_key,
                    record_type="daily_reported",
                    is_original=True,
                    observed_at=utcnow(),
                )
                db.add(hist)
                existing_history[rec_key] = hist

            if arrival_qty is not None:
                arr_key = stable_key("arr", source.id, mandi.id, commodity.id, parsed_date)
                existing_arr = db.scalar(
                    select(MarketArrival).where(MarketArrival.source_record_key == arr_key)
                )
                if not existing_arr:
                    db.add(
                        MarketArrival(
                            mandi_id=mandi.id,
                            commodity_id=commodity.id,
                            market_date=parsed_date,
                            quantity=arrival_qty,
                            unit=val("arrival_unit") or "Tonnes",
                            source_id=source.id,
                            source_record_key=arr_key,
                        )
                    )

            batch.valid_rows += 1
            if flags:
                batch.flagged_rows += 1
            raw_records_to_add.append(
                RawImportRecord(
                    batch_id=batch.id,
                    row_number=global_row_num,
                    raw_payload=dict(row),
                    validation_status="flagged" if flags else "valid",
                    validation_errors=flags,
                    normalized_price_id=price_obj.id,
                )
            )

    if raw_records_to_add:
        db.add_all(raw_records_to_add)

    batch.status = (
        "completed_with_errors" if (batch.rejected_rows > 0 or batch.flagged_rows > 0) else "completed"
    )
    batch.completed_at = utcnow()
    batch.summary = {
        "top_errors": sorted(error_counts.items(), key=lambda x: -x[1])[:10],
        "csv_files_processed": [name for name, _ in csv_streams],
    }
    source.last_sync_at = utcnow()
    if batch.valid_rows > 0:
        source.last_success_at = utcnow()

    db.add(
        AdministrativeAction(
            actor_user_id=uploaded_by.id,
            action_type="dataset_imported",
            entity_type="import_batch",
            entity_id=str(batch.id),
            summary=(
                f"Imported {batch.file_name}: {batch.inserted_rows} inserted, "
                f"{batch.updated_rows} updated, {batch.duplicate_rows} duplicates, "
                f"{batch.rejected_rows} rejected, {batch.flagged_rows} flagged."
            ),
            after_data={
                "total_rows": batch.total_rows,
                "inserted_rows": batch.inserted_rows,
                "rejected_rows": batch.rejected_rows,
                "flagged_rows": batch.flagged_rows,
            },
        )
    )
    db.commit()
    db.refresh(batch)

    if batch.inserted_rows > 0 or batch.updated_rows > 0:
        evaluate_alerts(db)

    return batch
