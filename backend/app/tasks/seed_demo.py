from __future__ import annotations

import argparse
from pathlib import Path

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import District, Mandi, Role, State, User, UserProfile
from app.services.geocode_seed import geocode_missing_mandis
from app.services.normalization import normalize_name
from app.services.seed_service import ensure_rbac_and_sources, seed_reference_data


def seed_demo_users(db: Session) -> list[str]:
    """Create clearly named local demonstration accounts with role scope.

    Passwords come from environment settings. No default password is used in
    production unless explicitly configured. Existing accounts are not modified.
    """

    settings = get_settings()
    ensure_rbac_and_sources(db)
    roles = {r.name: r for r in db.scalars(select(Role)).all()}
    state = db.scalar(select(State).where(State.normalized_name == "karnataka"))
    district = None
    mandi = None
    if state:
        district = db.scalar(
            select(District)
            .where(
                District.state_id == state.id,
                or_(
                    District.normalized_name.like("%bengaluru%"),
                    District.normalized_name.like("%bangalore%"),
                ),
            )
            .order_by(District.name)
            .limit(1)
        )
        if not district:
            district = db.scalar(
                select(District).where(District.state_id == state.id).order_by(District.name).limit(1)
            )
        if district:
            mandi = db.scalar(
                select(Mandi)
                .where(Mandi.district_id == district.id)
                .order_by(Mandi.name)
                .limit(1)
            )
    if not mandi:
        mandi = db.scalar(select(Mandi).order_by(Mandi.id).limit(1))
    if not state and mandi:
        state = db.get(State, mandi.state_id)
        district = db.get(District, mandi.district_id)

    accounts = [
        ("farmer@demo.bharatmandi.local", "Farmer Demo", "farmer", settings.farmer_seed_password, state, district, None, "en"),
        ("central@demo.bharatmandi.local", "Central Admin Demo", "central_admin", settings.admin_seed_password, None, None, None, "en"),
        ("superadmin@demo.bharatmandi.local", "Super Admin Demo", "super_admin", settings.admin_seed_password, None, None, None, "en"),
        ("state@demo.bharatmandi.local", "State Admin Demo (Karnataka)", "state_admin", settings.admin_seed_password, state, None, None, "en"),
        ("district@demo.bharatmandi.local", "District Officer Demo", "district_officer", settings.admin_seed_password, state, district, None, "en"),
        ("mandi@demo.bharatmandi.local", "Mandi Officer Demo", "mandi_officer", settings.admin_seed_password, state, district, mandi, "en"),
    ]
    created: list[str] = []
    for email, name, role_name, password, st, di, ma, language in accounts:
        if db.scalar(select(User.id).where(User.email == email)):
            continue
        role = roles.get(role_name)
        if not role:
            continue
        user = User(
            email=email,
            full_name=name,
            password_hash=hash_password(password),
            role_id=role.id,
            is_active=True,
            is_verified=True,
        )
        user.profile = UserProfile(
            preferred_language=language,
            state_id=st.id if st else None,
            district_id=di.id if di else None,
            mandi_id=ma.id if ma else None,
            village="Demo village" if role_name == "farmer" else None,
        )
        db.add(user)
        created.append(email)
    db.commit()
    return created


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed roles, sources and reference master data.")
    parser.add_argument(
        "--filters",
        default=str(Path(__file__).resolve().parents[2] / "seed" / "agmarknet_filters.json"),
        help="Path to the saved official AGMARKNET 2.0 filters JSON.",
    )
    parser.add_argument("--skip-users", action="store_true")
    args = parser.parse_args()
    import json

    filters_path = Path(args.filters)
    if not filters_path.is_file():
        fallback = Path(__file__).resolve().parents[3] / "data" / "investigation" / "agmarknet_filters.json"
        filters_path = fallback
    if not filters_path.is_file():
        raise SystemExit(
            "AGMARKNET filters snapshot not found. Save the public GET /v1/daily-price-arrival/filters "
            "response to backend/seed/agmarknet_filters.json or pass --filters."
        )
    payload = json.loads(filters_path.read_text(encoding="utf-8"))
    db = SessionLocal()
    try:
        ensure_rbac_and_sources(db)
        counts = seed_reference_data(db, payload)
        print("Seeded reference data:", counts)
        geocoded = geocode_missing_mandis(db)
        print("Geocoded mandis:", geocoded)
        if not args.skip_users:
            created = seed_demo_users(db)
            print("Created demo users:", created)
    finally:
        db.close()


if __name__ == "__main__":
    main()

