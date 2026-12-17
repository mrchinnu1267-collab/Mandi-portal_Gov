from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Commodity,
    CommodityVariety,
    DataSource,
    District,
    Mandi,
    Permission,
    Role,
    State,
)
from app.models.entities import ROLE_NAMES
from app.services.normalization import (
    UNION_TERRITORIES,
    canonical_state,
    clean_text,
    normalize_name,
    state_display_name,
)


logger = logging.getLogger("bmc.seed")


ROLE_DESCRIPTIONS = {
    "public_user": "Unauthenticated or non-farmer public visitor",
    "farmer": "Farmer using market prices, comparison, alerts and profile tools",
    "mandi_officer": "Mandi/APMC officer with access limited to assigned mandi",
    "district_officer": "District agriculture officer with district-level access",
    "state_admin": "State agriculture administrator with state-level access",
    "central_admin": "Central government analyst/administrator with national access",
    "super_admin": "Platform super administrator managing roles and operations",
}

PERMISSIONS = {
    "prices.read": "View daily reported prices, comparisons and history",
    "farmer.use": "Use personal favorites, alerts and notifications",
    "analytics.read": "View analytical overview and market intelligence",
    "admin.dashboard": "Access the administration portal",
    "admin.sync": "Trigger or inspect government data synchronization",
    "admin.reports": "Generate and download administrative reports",
    "admin.review": "Review data quality, flags and correction requests",
    "admin.manage": "Manage mandi master data and configuration",
}

ROLE_PERMISSIONS = {
    "public_user": ["prices.read", "analytics.read"],
    "farmer": ["prices.read", "analytics.read", "farmer.use"],
    "mandi_officer": ["prices.read", "analytics.read", "admin.dashboard", "admin.review", "admin.manage"],
    "district_officer": ["prices.read", "analytics.read", "admin.dashboard", "admin.review", "admin.manage"],
    "state_admin": [
        "prices.read",
        "analytics.read",
        "admin.dashboard",
        "admin.review",
        "admin.manage",
        "admin.reports",
        "admin.sync",
    ],
    "central_admin": [
        "prices.read",
        "analytics.read",
        "admin.dashboard",
        "admin.review",
        "admin.manage",
        "admin.reports",
        "admin.sync",
    ],
    "super_admin": [
        "prices.read",
        "analytics.read",
        "admin.dashboard",
        "admin.review",
        "admin.manage",
        "admin.reports",
        "admin.sync",
    ],
}

SOURCE_DEFINITIONS = [
    {
        "code": "OGD_MANDI_DAILY",
        "name": "Current Daily Price of Various Commodities from Various Markets (Mandi)",
        "organization": "Ministry of Agriculture and Farmers Welfare / Directorate of Marketing and Inspection (DMI), via data.gov.in",
        "source_url": "https://www.data.gov.in/catalog/current-daily-price-various-commodities-various-markets-mandi",
        "license_name": "Government Open Data License – India (GODL)",
        "license_url": "https://www.data.gov.in/policy/opendata",
        "description": (
            "Official OGD resource 9ef84268-d588-465a-a308-a864a43d0070, generated from the "
            "AGMARKNET portal. These are daily reported wholesale mandi prices, not live auctions. "
            "The source does not include arrival quantities in this resource."
        ),
        "is_official": True,
    },
    {
        "code": "AGMARKNET_LASTWEEK",
        "name": "AGMARKNET 2.0 – Commodity Prices During Last Week (public report)",
        "organization": "Directorate of Marketing and Inspection, Department of Agriculture and Farmers Welfare",
        "source_url": "https://agmarknet.gov.in/",
        "license_name": "AGMARKNET website information policy – reproduce with source attribution",
        "license_url": "https://agmarknet.gov.in/",
        "description": (
            "Optional supplemental history source. Public last-week report accessed on 2026-12-17 "
            "returns modal prices only for reported days; min/max and arrival fields are absent. "
            "Imported only into price_history with record_type=weekly_modal_history. Confirm "
            "automated-access terms with DMI before enabling scheduled production use."
        ),
        "is_official": True,
    },
    {
        "code": "ADMIN_CORRECTION",
        "name": "Administrative correction / review record",
        "organization": "Bharat Mandi Connect administration",
        "source_url": "",
        "license_name": "Internal audit record",
        "license_url": None,
        "description": "Reserved for attributable, audited corrections. Original official records are never overwritten.",
        "is_official": False,
    },
]


def ensure_rbac_and_sources(db: Session) -> dict[str, Any]:
    roles = {r.name: r for r in db.scalars(select(Role)).all()}
    for name in ROLE_NAMES:
        if name not in roles:
            role = Role(name=name, description=ROLE_DESCRIPTIONS[name])
            db.add(role)
            db.flush()
            roles[name] = role
    perms = {p.code: p for p in db.scalars(select(Permission)).all()}
    for code, description in PERMISSIONS.items():
        if code not in perms:
            perm = Permission(code=code, description=description)
            db.add(perm)
            db.flush()
            perms[code] = perm
    for role_name, codes in ROLE_PERMISSIONS.items():
        role = roles[role_name]
        existing = {p.code for p in role.permissions}
        for code in codes:
            if code not in existing:
                role.permissions.append(perms[code])
    sources = {s.code: s for s in db.scalars(select(DataSource)).all()}
    for definition in SOURCE_DEFINITIONS:
        if definition["code"] not in sources:
            source = DataSource(**definition)
            db.add(source)
            db.flush()
            sources[source.code] = source
    db.commit()
    return {"roles": roles, "permissions": perms, "sources": sources}


def seed_reference_data(db: Session, filters_payload: dict[str, Any]) -> dict[str, int]:
    """Load the publicly available AGMARKNET reference lists.

    The payload is the documented filters response from AGMARKNET 2.0:
    state_data, district_data, market_data, cmdt_data, variety_data and
    cmdt_group_data. 'All ...' placeholder rows (IDs >= 100000) are skipped.
    """

    ensure_rbac_and_sources(db)
    data = filters_payload.get("data", filters_payload)
    counts = {"states": 0, "districts": 0, "mandis": 0, "commodities": 0, "varieties": 0}
    states_by_ag: dict[int, State] = {}

    existing_states = {s.agmarknet_id: s for s in db.scalars(select(State)).all() if s.agmarknet_id}
    for row in data.get("state_data", []):
        ag_id = int(row["state_id"])
        if ag_id >= 100000:
            continue
        norm = canonical_state(row["state_name"])
        state = existing_states.get(ag_id)
        if not state:
            state = db.scalar(select(State).where(State.normalized_name == norm))
        if not state:
            state = State(
                name=state_display_name(norm, row["state_name"]),
                normalized_name=norm,
                agmarknet_id=ag_id,
                is_ut=norm in UNION_TERRITORIES,
            )
            db.add(state)
            db.flush()
            counts["states"] += 1
        elif state.agmarknet_id is None:
            state.agmarknet_id = ag_id
        states_by_ag[ag_id] = state

    district_by_ag: dict[int, District] = {}
    existing_districts = {
        d.agmarknet_id: d for d in db.scalars(select(District)).all() if d.agmarknet_id
    }
    district_by_name = {
        (d.state_id, d.normalized_name): d for d in db.scalars(select(District)).all()
    }
    for row in data.get("district_data", []):
        ag_id = int(row["id"])
        if ag_id >= 100000 or row.get("state_id") is None:
            continue
        state = states_by_ag.get(int(row["state_id"]))
        if not state:
            continue
        norm = normalize_name(row["district_name"])
        district = existing_districts.get(ag_id) or district_by_name.get((state.id, norm))
        if not district:
            district = District(
                state_id=state.id,
                name=clean_text(row["district_name"], 160),
                normalized_name=norm,
                agmarknet_id=ag_id,
            )
            db.add(district)
            db.flush()
            counts["districts"] += 1
        elif district.agmarknet_id is None:
            district.agmarknet_id = ag_id
        district_by_ag[ag_id] = district
        district_by_name[(state.id, norm)] = district

    existing_mandis = {m.agmarknet_id: m for m in db.scalars(select(Mandi)).all() if m.agmarknet_id}
    mandi_by_name = {
        (m.district_id, m.normalized_name): m for m in db.scalars(select(Mandi)).all()
    }
    for row in data.get("market_data", []):
        ag_id = int(row["id"])
        if ag_id >= 100000:
            continue
        state = states_by_ag.get(int(row.get("state_id") or 0))
        district = district_by_ag.get(int(row.get("district_id") or 0))
        if not state or not district or district.state_id != state.id:
            continue
        norm = normalize_name(row["mkt_name"])
        if (district.id, norm) in mandi_by_name:
            continue
        mandi = existing_mandis.get(ag_id)
        if not mandi:
            mandi = Mandi(
                state_id=state.id,
                district_id=district.id,
                name=clean_text(row["mkt_name"], 240),
                normalized_name=norm,
                agmarknet_id=ag_id,
            )
            db.add(mandi)
            counts["mandis"] += 1
            mandi_by_name[(district.id, norm)] = mandi
            existing_mandis[ag_id] = mandi
        if len(mandi_by_name) % 500 == 0:
            db.flush()
    db.flush()

    group_by_id = {int(r["id"]): r["cmdt_grp_name"] for r in data.get("cmdt_group_data", [])}
    commodity_by_ag: dict[int, Commodity] = {}
    existing_comms = {c.agmarknet_id: c for c in db.scalars(select(Commodity)).all() if c.agmarknet_id}
    comm_by_name = {c.normalized_name: c for c in db.scalars(select(Commodity)).all()}
    for row in data.get("cmdt_data", []):
        ag_id = int(row["cmdt_id"])
        if ag_id >= 100000:
            continue
        norm = normalize_name(row["cmdt_name"])
        commodity = existing_comms.get(ag_id) or comm_by_name.get(norm)
        if not commodity:
            commodity = Commodity(
                name=clean_text(row["cmdt_name"], 200),
                normalized_name=norm,
                commodity_group=group_by_id.get(int(row.get("cmdt_group_id") or 0)),
                agmarknet_id=ag_id,
            )
            db.add(commodity)
            db.flush()
            comm_by_name[norm] = commodity
            counts["commodities"] += 1
        elif commodity.agmarknet_id is None:
            commodity.agmarknet_id = ag_id
        commodity_by_ag[ag_id] = commodity

    existing_varieties = {
        (v.commodity_id, v.normalized_name): v for v in db.scalars(select(CommodityVariety)).all()
    }
    for row in data.get("variety_data", []):
        ag_id = int(row["id"])
        if ag_id >= 100000:
            continue
        cmdt_ids = row.get("cmdt_id")
        if cmdt_ids is None:
            continue
        if not isinstance(cmdt_ids, list):
            cmdt_ids = [cmdt_ids]
        norm = normalize_name(row.get("variety_name"))
        if not norm:
            continue
        for cmdt_ag_id in cmdt_ids:
            commodity = commodity_by_ag.get(int(cmdt_ag_id))
            if not commodity or (commodity.id, norm) in existing_varieties:
                continue
            variety = CommodityVariety(
                commodity_id=commodity.id,
                name=clean_text(row.get("variety_name"), 240),
                normalized_name=norm,
                agmarknet_id=ag_id if len(cmdt_ids) == 1 else None,
            )
            db.add(variety)
            existing_varieties[(commodity.id, norm)] = variety
            counts["varieties"] += 1
        if counts["varieties"] and counts["varieties"] % 1000 == 0:
            db.flush()
    db.commit()
    return counts

