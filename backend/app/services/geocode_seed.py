from __future__ import annotations

from decimal import Decimal
import hashlib
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Mandi, State


STATE_CENTROIDS: dict[str, tuple[float, float]] = {
    "andaman and nicobar islands": (11.7401, 92.6586),
    "andhra pradesh": (15.9129, 79.7400),
    "arunachal pradesh": (28.2180, 94.7278),
    "assam": (26.2006, 92.9376),
    "bihar": (25.0961, 85.3131),
    "chandigarh": (30.7333, 76.7794),
    "chhattisgarh": (21.2787, 81.8661),
    "dadra and nagar haveli and daman and diu": (20.3974, 72.8328),
    "delhi": (28.7041, 77.1025),
    "goa": (15.2993, 74.1240),
    "gujarat": (22.2587, 71.1924),
    "haryana": (29.0588, 76.0856),
    "himachal pradesh": (31.1048, 77.1734),
    "jammu and kashmir": (33.7782, 76.5762),
    "jharkhand": (23.6102, 85.2799),
    "karnataka": (15.3173, 75.7139),
    "kerala": (10.8505, 76.2711),
    "ladakh": (34.1526, 77.5771),
    "lakshadweep": (10.5667, 72.6417),
    "madhya pradesh": (22.9734, 78.6569),
    "maharashtra": (19.7515, 75.7139),
    "manipur": (24.6637, 93.9063),
    "meghalaya": (25.4670, 91.3662),
    "mizoram": (23.1645, 92.9376),
    "nagaland": (26.1584, 94.5624),
    "odisha": (20.9517, 85.0985),
    "puducherry": (11.9416, 79.8083),
    "punjab": (31.1471, 75.3412),
    "rajasthan": (27.0238, 74.2179),
    "sikkim": (27.5330, 88.5122),
    "tamil nadu": (11.1271, 78.6569),
    "telangana": (18.1124, 79.0193),
    "tripura": (23.9408, 91.9882),
    "uttar pradesh": (26.8467, 80.9462),
    "uttarakhand": (30.0668, 79.0193),
    "west bengal": (22.9868, 87.8550),
}

AP_MANDI_COORDS: dict[str, tuple[float, float]] = {
    "guntur": (16.3067, 80.4365),
    "tenali": (16.2430, 80.6400),
    "vijayawada": (16.5062, 80.6480),
    "kurnool": (15.8281, 78.0373),
    "adoni": (15.6279, 77.2750),
    "anantapur": (14.6819, 77.6006),
    "rajahmundry": (17.0005, 81.8040),
    "tirupati": (13.6288, 79.4192),
    "nellore": (14.4426, 79.9865),
    "ongole": (15.5057, 80.0499),
    "visakhapatnam": (17.6868, 83.2185),
    "kadapa": (14.4673, 78.8242),
    "eluru": (16.7107, 81.0952),
    "kakinada": (16.9891, 82.2475),
    "chittoor": (13.2172, 79.1003),
    "srikakulam": (18.2949, 83.8938),
    "vizianagaram": (18.1067, 83.3956),
    "machilipatnam": (16.1875, 81.1389),
    "nandyal": (15.4777, 78.4873),
    "proddatur": (14.7502, 78.5481),
    "hindupur": (13.8281, 77.4914),
    "madanapalle": (13.5503, 78.5029),
    "bhimavaram": (16.5449, 81.5212),
    "tadepalligudem": (16.8147, 81.5271),
    "narasaraopet": (16.2347, 80.0492),
}


def _deterministic_offset(key: str, span: float = 0.85) -> tuple[float, float]:
    digest = hashlib.sha256(key.encode("utf-8")).digest()
    a = int.from_bytes(digest[:4], "big") / 0xFFFFFFFF
    b = int.from_bytes(digest[4:8], "big") / 0xFFFFFFFF
    return (a - 0.5) * 2.0 * span, (b - 0.5) * 2.0 * span


def geocode_missing_mandis(db: Session) -> int:
    """Populate static coordinates for any mandi without latitude/longitude."""
    states = {s.id: s.normalized_name for s in db.scalars(select(State)).all()}
    mandis = db.scalars(
        select(Mandi).where((Mandi.latitude.is_(None)) | (Mandi.longitude.is_(None)))
    ).all()
    updated = 0
    for m in mandis:
        st_norm = states.get(m.state_id, "")
        lat, lon = STATE_CENTROIDS.get(st_norm, (21.1458, 79.0882))
        accuracy = "state_centroid_spread"
        if st_norm == "andhra pradesh":
            for city, coords in AP_MANDI_COORDS.items():
                if city in m.normalized_name:
                    lat, lon = coords
                    accuracy = "ap_city_centroid"
                    break
            else:
                dlat, dlon = _deterministic_offset(f"{m.district_id}:{m.normalized_name}", span=0.6)
                lat, lon = lat + dlat, lon + dlon
        else:
            dlat, dlon = _deterministic_offset(f"{m.district_id}:{m.normalized_name}", span=0.9)
            lat, lon = lat + dlat, lon + dlon

        m.latitude = Decimal(f"{lat:.6f}")
        m.longitude = Decimal(f"{lon:.6f}")
        m.geocode_source = "static_india_seed"
        m.geocode_accuracy = accuracy
        updated += 1
    if updated:
        db.commit()
    return updated
