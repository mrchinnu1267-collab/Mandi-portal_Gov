from __future__ import annotations

import csv
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from io import StringIO
import os
from pathlib import Path
from typing import Any
import uuid
from xml.sax.saxutils import escape

from fastapi import HTTPException
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import enforce_scope, scope_for
from app.core.config import get_settings
from app.models import (
    Commodity,
    DataSource,
    District,
    Mandi,
    MandiPrice,
    PriceHistory,
    Report,
    State,
    User,
)


REPORT_TITLES = {
    "daily_mandi_price": "Daily Mandi Price Report",
    "weekly_market": "Weekly Market Report",
    "monthly_agricultural_market": "Monthly Agricultural Market Report",
    "state_price_comparison": "State-wise Price Comparison",
    "commodity_price": "Commodity-wise Price Report",
    "mandi_reporting_performance": "Mandi Reporting Performance Report",
}


def _clean_number(value: Any) -> Any:
    if isinstance(value, Decimal):
        return float(value)
    return value


def _report_rows(
    db: Session, report_type: str, params: dict[str, Any], scope: dict[str, int | None]
) -> tuple[list[str], list[list[Any]], str, str]:
    state_id = scope.get("state_id") if scope.get("state_id") is not None else params.get("state_id")
    district_id = (
        scope.get("district_id") if scope.get("district_id") is not None else params.get("district_id")
    )
    commodity_id = params.get("commodity_id")
    limit = int(params.get("limit") or 5000)
    if state_id:
        enforce_scope(scope, state_id=state_id)
    if district_id:
        enforce_scope(scope, district_id=district_id)

    if report_type == "daily_mandi_price":
        conditions = [MandiPrice.record_type == "daily_reported"]
        if state_id:
            conditions.append(MandiPrice.state_id == state_id)
        if district_id:
            conditions.append(MandiPrice.district_id == district_id)
        if commodity_id:
            conditions.append(MandiPrice.commodity_id == commodity_id)
        as_of = db.scalar(select(func.max(MandiPrice.market_date)).where(*conditions))
        if not as_of:
            return (
                ["State", "District", "Mandi", "Commodity", "Variety", "Grade", "Market Date", "Min Price (Rs/quintal)", "Max Price (Rs/quintal)", "Modal Price (Rs/quintal)", "Source", "Record Type"],
                [],
                REPORT_TITLES[report_type],
                "No daily-reported observations are available for the selected scope.",
            )
        rows_q = db.execute(
            select(
                State.name,
                District.name,
                Mandi.name,
                Commodity.name,
                MandiPrice.variety,
                MandiPrice.grade,
                MandiPrice.market_date,
                MandiPrice.min_price,
                MandiPrice.max_price,
                MandiPrice.modal_price,
                DataSource.name,
                MandiPrice.record_type,
            )
            .join(State, State.id == MandiPrice.state_id)
            .join(District, District.id == MandiPrice.district_id)
            .join(Mandi, Mandi.id == MandiPrice.mandi_id)
            .join(Commodity, Commodity.id == MandiPrice.commodity_id)
            .join(DataSource, DataSource.id == MandiPrice.source_id)
            .where(*conditions, MandiPrice.market_date == as_of)
            .order_by(State.name, District.name, Mandi.name, Commodity.name, MandiPrice.modal_price.desc().nullslast())
            .limit(limit)
        ).all()
        columns = ["State", "District", "Mandi", "Commodity", "Variety", "Grade", "Market Date", "Min Price (Rs/quintal)", "Max Price (Rs/quintal)", "Modal Price (Rs/quintal)", "Source", "Record Type"]
        rows = [[_clean_number(v) for v in row] for row in rows_q]
        return columns, rows, REPORT_TITLES[report_type], f"Reporting date: {as_of.isoformat()}. Daily reported wholesale prices, not live auction prices."

    if report_type in ("weekly_market", "monthly_agricultural_market"):
        days = 7 if report_type == "weekly_market" else 30
        conditions = [PriceHistory.modal_price.is_not(None)]
        if state_id:
            conditions.append(PriceHistory.state_id == state_id)
        if district_id:
            conditions.append(PriceHistory.district_id == district_id)
        if commodity_id:
            conditions.append(PriceHistory.commodity_id == commodity_id)
        end = db.scalar(select(func.max(PriceHistory.market_date)).where(*conditions))
        if not end:
            cols = (
                ["State", "Commodity", "Market Date", "Reporting Mandis", "Observations", "Avg Min", "Avg Max", "Avg Modal"]
                if report_type == "weekly_market"
                else ["State", "Commodity", "Observations", "Reporting Mandis", "Avg Min", "Avg Max", "Avg Modal", "Min Modal", "Max Modal", "Latest Market Date"]
            )
            return cols, [], REPORT_TITLES[report_type], "No stored history observations are available for this scope."
        start = end - timedelta(days=days - 1)
        if report_type == "weekly_market":
            rows_q = db.execute(
                select(
                    State.name,
                    Commodity.name,
                    PriceHistory.market_date,
                    func.count(func.distinct(PriceHistory.mandi_id)),
                    func.count(PriceHistory.id),
                    func.avg(PriceHistory.min_price),
                    func.avg(PriceHistory.max_price),
                    func.avg(PriceHistory.modal_price),
                )
                .join(State, State.id == PriceHistory.state_id)
                .join(Commodity, Commodity.id == PriceHistory.commodity_id)
                .where(*conditions, PriceHistory.market_date >= start, PriceHistory.market_date <= end)
                .group_by(State.name, Commodity.name, PriceHistory.market_date)
                .order_by(State.name, Commodity.name, PriceHistory.market_date)
                .limit(limit)
            ).all()
            columns = ["State", "Commodity", "Market Date", "Reporting Mandis", "Observations", "Avg Min", "Avg Max", "Avg Modal"]
            rows = [[_clean_number(v) for v in row] for row in rows_q]
        else:
            rows_q = db.execute(
                select(
                    State.name,
                    Commodity.name,
                    func.count(PriceHistory.id),
                    func.count(func.distinct(PriceHistory.mandi_id)),
                    func.avg(PriceHistory.min_price),
                    func.avg(PriceHistory.max_price),
                    func.avg(PriceHistory.modal_price),
                    func.min(PriceHistory.modal_price),
                    func.max(PriceHistory.modal_price),
                    func.max(PriceHistory.market_date),
                )
                .join(State, State.id == PriceHistory.state_id)
                .join(Commodity, Commodity.id == PriceHistory.commodity_id)
                .where(*conditions, PriceHistory.market_date >= start, PriceHistory.market_date <= end)
                .group_by(State.name, Commodity.name)
                .order_by(State.name, Commodity.name)
                .limit(limit)
            ).all()
            columns = ["State", "Commodity", "Observations", "Reporting Mandis", "Avg Min", "Avg Max", "Avg Modal", "Min Modal", "Max Modal", "Latest Market Date"]
            rows = [[_clean_number(v) for v in row] for row in rows_q]
        return (
            columns,
            rows,
            REPORT_TITLES[report_type],
            f"Window: {start.isoformat()} to {end.isoformat()} ({days} days, ending on latest stored observation). Averages are of stored observations; dates without reports are omitted.",
        )

    if report_type == "state_price_comparison":
        conditions = [MandiPrice.record_type == "daily_reported"]
        if state_id:
            conditions.append(MandiPrice.state_id == state_id)
        if district_id:
            conditions.append(MandiPrice.district_id == district_id)
        if commodity_id:
            conditions.append(MandiPrice.commodity_id == commodity_id)
        end = db.scalar(select(func.max(MandiPrice.market_date)).where(*conditions))
        if not end:
            return ["State", "Reporting Mandis", "Daily Records", "Commodities", "Avg Min", "Avg Max", "Avg Modal"], [], REPORT_TITLES[report_type], "No daily-reported observations are available."
        rows_q = db.execute(
            select(
                State.name,
                func.count(func.distinct(MandiPrice.mandi_id)),
                func.count(MandiPrice.id),
                func.count(func.distinct(MandiPrice.commodity_id)),
                func.avg(MandiPrice.min_price),
                func.avg(MandiPrice.max_price),
                func.avg(MandiPrice.modal_price),
            )
            .join(State, State.id == MandiPrice.state_id)
            .where(*conditions, MandiPrice.market_date == end)
            .group_by(State.name)
            .order_by(func.avg(MandiPrice.modal_price).desc().nullslast())
            .limit(limit)
        ).all()
        columns = ["State", "Reporting Mandis", "Daily Records", "Commodities", "Avg Min", "Avg Max", "Avg Modal"]
        rows = [[_clean_number(v) for v in row] for row in rows_q]
        return columns, rows, REPORT_TITLES[report_type], f"Latest reporting date: {end.isoformat()}. State averages are simple unweighted averages of stored observations and are not official price indices."

    if report_type == "commodity_price":
        conditions = [MandiPrice.record_type == "daily_reported"]
        if state_id:
            conditions.append(MandiPrice.state_id == state_id)
        if district_id:
            conditions.append(MandiPrice.district_id == district_id)
        if commodity_id:
            conditions.append(MandiPrice.commodity_id == commodity_id)
        end = db.scalar(select(func.max(MandiPrice.market_date)).where(*conditions))
        if not end:
            return ["Commodity", "Commodities Group", "Observations", "Reporting Mandis", "States", "Avg Min", "Avg Max", "Avg Modal"], [], REPORT_TITLES[report_type], "No daily-reported observations are available."
        rows_q = db.execute(
            select(
                Commodity.name,
                Commodity.commodity_group,
                func.count(MandiPrice.id),
                func.count(func.distinct(MandiPrice.mandi_id)),
                func.count(func.distinct(MandiPrice.state_id)),
                func.avg(MandiPrice.min_price),
                func.avg(MandiPrice.max_price),
                func.avg(MandiPrice.modal_price),
            )
            .join(Commodity, Commodity.id == MandiPrice.commodity_id)
            .where(*conditions, MandiPrice.market_date == end)
            .group_by(Commodity.name, Commodity.commodity_group)
            .order_by(func.count(MandiPrice.id).desc())
            .limit(limit)
        ).all()
        columns = ["Commodity", "Commodity Group", "Observations", "Reporting Mandis", "States", "Avg Min", "Avg Max", "Avg Modal"]
        rows = [[_clean_number(v) for v in row] for row in rows_q]
        return columns, rows, REPORT_TITLES[report_type], f"Latest reporting date: {end.isoformat()}. Averages include all reported varieties/grades in this scope."

    if report_type == "mandi_reporting_performance":
        conditions = [PriceHistory.modal_price.is_not(None)]
        if state_id:
            conditions.append(PriceHistory.state_id == state_id)
        if district_id:
            conditions.append(PriceHistory.district_id == district_id)
        if commodity_id:
            conditions.append(PriceHistory.commodity_id == commodity_id)
        end = db.scalar(select(func.max(PriceHistory.market_date)).where(*conditions))
        if not end:
            return ["State", "District", "Mandi", "Reporting Days in Window", "Observations", "Latest Report Date"], [], REPORT_TITLES[report_type], "No stored observations are available."
        start = end - timedelta(days=29)
        rows_q = db.execute(
            select(
                State.name,
                District.name,
                Mandi.name,
                func.count(func.distinct(PriceHistory.market_date)),
                func.count(PriceHistory.id),
                func.max(PriceHistory.market_date),
            )
            .join(State, State.id == PriceHistory.state_id)
            .join(District, District.id == PriceHistory.district_id)
            .join(Mandi, Mandi.id == PriceHistory.mandi_id)
            .where(*conditions, PriceHistory.market_date >= start, PriceHistory.market_date <= end)
            .group_by(State.name, District.name, Mandi.name)
            .order_by(func.count(func.distinct(PriceHistory.market_date)).desc(), Mandi.name)
            .limit(limit)
        ).all()
        columns = ["State", "District", "Mandi", "Reporting Days in Window", "Observations", "Latest Report Date"]
        rows = [[_clean_number(v) for v in row] for row in rows_q]
        return columns, rows, REPORT_TITLES[report_type], f"Window: {start.isoformat()} to {end.isoformat()}. Counts include only stored observations and should not be read as a statutory compliance assessment."

    raise HTTPException(status_code=422, detail="Unsupported report type.")


def _write_csv(path: Path, columns: list[str], rows: list[list[Any]], notes: str) -> None:
    with path.open("w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle)
        writer.writerow(columns)
        for row in rows:
            writer.writerow(["" if value is None else value for value in row])
        writer.writerow([])
        writer.writerow([notes])
        writer.writerow(["Generated by Bharat Mandi Connect. Independent platform; not an official Government of India service."])


def _write_xlsx(path: Path, columns: list[str], rows: list[list[Any]], notes: str, title: str) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Report"
    ws.append(columns)
    header_fill = PatternFill("solid", fgColor="EAF6EE")
    for cell in ws[1]:
        cell.font = Font(bold=True, color="105C35")
        cell.fill = header_fill
        cell.alignment = cell.alignment.copy(wrap_text=True)
    for row in rows:
        ws.append([None if value is None else value for value in row])
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    for idx, col in enumerate(columns, start=1):
        width = max(12, min(42, len(str(col)) + 2))
        ws.column_dimensions[ws.cell(row=1, column=idx).column_letter].width = width
    ws2 = wb.create_sheet("Notes")
    ws2.append(["Report", title])
    ws2.append(["Generated (UTC)", datetime.now(timezone.utc).isoformat()])
    ws2.append(["Notes", notes])
    ws2.append(["Attribution", "Source: data.gov.in / AGMARKNET; Ministry of Agriculture and Farmers Welfare, Government of India. See data source metadata in the portal."])
    ws2.append(["Disclaimer", "Independent platform. Not an official Government of India service. Daily reported prices are not live auction prices."])
    ws2.column_dimensions["A"].width = 24
    ws2.column_dimensions["B"].width = 110
    wb.save(path)


def _write_pdf(path: Path, columns: list[str], rows: list[list[Any]], notes: str, title: str) -> tuple[int, bool]:
    styles = getSampleStyleSheet()
    story = [
        Paragraph(escape(title), styles["Title"]),
        Paragraph("Bharat Mandi Connect — independent agricultural market intelligence platform", styles["Normal"]),
        Spacer(1, 4 * mm),
        Paragraph(escape(notes), styles["Normal"]),
        Spacer(1, 4 * mm),
    ]
    truncated = len(rows) > 1000
    display_rows = rows[:1000]
    table_data = [[Paragraph(f"<b>{escape(str(col))}</b>", styles["BodyText"]) for col in columns]]
    for row in display_rows:
        table_data.append(
            [Paragraph(escape("" if value is None else str(value)), styles["BodyText"]) for value in row]
        )
    table = Table(table_data, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EAF6EE")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#105C35")),
                ("FONTSIZE", (0, 0), (-1, -1), 6),
                ("LEADING", (0, 0), (-1, -1), 7.5),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#C9D8CC")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F7F9F7")]),
                ("LEFTPADDING", (0, 0), (-1, -1), 3),
                ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 4 * mm))
    if truncated:
        story.append(
            Paragraph(
                f"PDF export is limited to the first 1000 of {len(rows)} rows. Use CSV or Excel for the full dataset.",
                styles["Normal"],
            )
        )
    story.append(
        Paragraph(
            "Generated from stored official daily-reported records. Not an official Government of India service. "
            "Verify prices locally before selling.",
            styles["Normal"],
        )
    )
    doc = SimpleDocTemplate(
        str(path),
        pagesize=landscape(A4),
        leftMargin=8 * mm,
        rightMargin=8 * mm,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
        title=title,
        author="Bharat Mandi Connect",
    )
    doc.build(story)
    return min(len(rows), 1000), truncated


def report_payload(report: Report) -> dict[str, Any]:
    settings = get_settings()
    return {
        "id": str(report.id),
        "report_type": report.report_type,
        "format": report.format,
        "title": report.title,
        "parameters": report.parameters or {},
        "row_count": report.row_count,
        "generated_by": str(report.generated_by),
        "created_at": report.created_at.isoformat() if report.created_at else None,
        "download_url": f"{settings.api_v1_prefix}/admin/reports/{report.id}/download",
    }


def generate_report(
    db: Session, user: User, payload: dict[str, Any], scope: dict[str, int | None] | None = None
) -> Report:
    settings = get_settings()
    if user.role.name not in ("state_admin", "central_admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Report generation is limited to state/central administrators.")
    scope = scope or scope_for(user)
    # A state administrator cannot generate a different state's report.
    requested_state = payload.get("state_id")
    enforce_scope(scope, state_id=requested_state, district_id=payload.get("district_id"))
    columns, rows, title, notes = _report_rows(db, payload["report_type"], payload, scope)
    report_id = uuid.uuid4()
    directory = Path(settings.reports_dir)
    directory.mkdir(parents=True, exist_ok=True)
    fmt = payload.get("format", "csv")
    path = directory / f"{report_id}.{fmt}"
    row_count = len(rows)
    parameters = {
        "state_id": scope.get("state_id") or requested_state,
        "district_id": scope.get("district_id") or payload.get("district_id"),
        "commodity_id": payload.get("commodity_id"),
        "limit": payload.get("limit", 5000),
        "notes": notes,
        "columns": columns,
    }
    if fmt == "csv":
        _write_csv(path, columns, rows, notes)
    elif fmt == "xlsx":
        _write_xlsx(path, columns, rows, notes, title)
    elif fmt == "pdf":
        written, truncated = _write_pdf(path, columns, rows, notes, title)
        parameters["pdf_rows_written"] = written
        parameters["pdf_truncated"] = truncated
        row_count = written
    else:
        raise HTTPException(status_code=422, detail="Unsupported report format.")
    report = Report(
        id=report_id,
        report_type=payload["report_type"],
        format=fmt,
        title=title,
        parameters=parameters,
        file_path=str(path),
        row_count=row_count,
        generated_by=user.id,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report

