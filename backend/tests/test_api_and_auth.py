from __future__ import annotations

import io
import uuid
import zipfile

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import SessionLocal
from app.main import app
from app.models import Commodity, ImportBatch, User


client = TestClient(app)


def _admin_headers() -> dict[str, str]:
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "central@demo.bharatmandi.local", "password": "Admin@12345"},
    )
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_health_and_root():
    r_root = client.get("/")
    assert r_root.status_code == 200
    assert "MandiMitra" in r_root.json()["name"]

    r_health = client.get("/health")
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "ok"


def test_public_market_and_intelligence_endpoints():
    states = client.get("/api/v1/locations/states")
    assert states.status_code == 200
    assert len(states.json()["items"]) >= 28

    commodities = client.get("/api/v1/commodities?limit=10")
    assert commodities.status_code == 200
    items = commodities.json()["items"]
    assert len(items) > 0
    cid = items[0]["id"]

    prices = client.get(f"/api/v1/prices?commodity_id={cid}&limit=5")
    assert prices.status_code == 200
    assert "items" in prices.json()

    compare = client.get(f"/api/v1/prices/compare?commodity_id={cid}&limit=5")
    assert compare.status_code == 200
    assert compare.json()["commodity_id"] == cid

    history = client.get(f"/api/v1/prices/history?commodity_id={cid}&days=30")
    assert history.status_code == 200
    assert history.json()["commodity_id"] == cid

    intel = client.get("/api/v1/analytics/intelligence")
    assert intel.status_code == 200
    assert "highest_modal_markets" in intel.json()
    assert "historical_volatility" in intel.json()


def test_calculator_estimate():
    resp = client.post(
        "/api/v1/calculator/estimate",
        json={
            "quantity": 500,
            "unit": "kg",
            "expected_price_per_quintal": 2400,
            "transport_cost": 400,
            "handling_cost": 100,
            "other_cost": 50,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["quantity_quintals"] == 5.0
    assert data["gross_selling_value"] == 12000.0
    assert data["estimated_net_proceeds"] == 11450.0
    assert data["is_estimate"] is True


def test_farmer_auth_rbac_alerts_and_saved_comparisons():
    unique_email = f"pytest_farmer_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Pytest Farmer",
            "email": unique_email,
            "password": "TestPassword@123",
            "preferred_language": "te",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    try:
        # Security: Farmer cannot access admin or dataset upload endpoints
        assert client.get("/api/v1/admin/dashboard", headers=headers).status_code == 403
        assert client.get("/api/v1/analytics/anomalies", headers=headers).status_code == 403
        assert (
            client.post(
                "/api/v1/admin/imports/upload",
                headers=headers,
                files={"file": ("test.csv", b"a,b\n1,2\n", "text/csv")},
            ).status_code
            == 403
        )

        # Farmer profile in Telugu
        me = client.get("/api/v1/farmer/profile", headers=headers)
        assert me.status_code == 200
        assert me.json()["profile"]["preferred_language"] == "te"

        with SessionLocal() as db:
            commodity = db.scalar(select(Commodity).limit(1))
            assert commodity is not None
            cid = commodity.id

        # Target price alert
        alert = client.post(
            "/api/v1/farmer/price-alerts",
            headers=headers,
            json={
                "commodity_id": cid,
                "alert_type": "pct_increase",
                "threshold_pct": 10,
            },
        )
        assert alert.status_code == 201
        alert_id = alert.json()["id"]
        assert alert.json()["alert_type"] == "pct_increase"
        assert client.delete(f"/api/v1/farmer/price-alerts/{alert_id}", headers=headers).status_code == 200

        # Saved comparison
        comp = client.post(
            "/api/v1/farmer/saved-comparisons",
            headers=headers,
            json={"title": "My AP Comparison", "commodity_id": cid, "mandi_ids": [1, 2]},
        )
        assert comp.status_code == 201
        comp_id = comp.json()["id"]
        assert client.delete(f"/api/v1/farmer/saved-comparisons/{comp_id}", headers=headers).status_code == 200
    finally:
        with SessionLocal() as db:
            u = db.scalar(select(User).where(User.email == unique_email))
            if u:
                db.delete(u)
                db.commit()


def test_controlled_csv_and_zip_imports_and_security():
    headers = _admin_headers()
    unique_source = f"PYTEST_SAMPLE_{uuid.uuid4().hex[:6]}"
    csv_body = (
        "State,District,Market,Commodity,Variety,Grade,Arrival_Date,Min_Price,Max_Price,Modal_Price,Price_Unit,Arrival_Qty\n"
        "Andhra Pradesh,Guntur,Guntur APMC,Chili Red,Teja,FAQ,17/12/2026,14200,17800,16400,INR/quintal,420\n"
        "Andhra Pradesh,Guntur,Guntur APMC,Chili Red,Teja,FAQ,17/12/2026,14200,17800,16400,INR/quintal,420\n"
        "Andhra Pradesh,Guntur,Guntur APMC,Tomato,Desi,FAQ,17/12/2026,12,20,16,INR/kg,50\n"
        "Andhra Pradesh,Guntur,Guntur APMC,Onion,Local,FAQ,bad-date,1000,1500,1200,INR/quintal,10\n"
        "Andhra Pradesh,Guntur,Guntur APMC,Onion,Local,FAQ,17/12/2026,2000,1500,1700,INR/quintal,10\n"
        "Andhra Pradesh,Guntur,Guntur APMC,Paddy(Common),BPT,FAQ,17/12/2026,,,NR,INR/quintal,10\n"
        "Andhra Pradesh,Guntur,Guntur APMC,Turmeric,Cuddapah,FAQ,17/12/2026,260000,280000,270000,INR/quintal,5\n"
    ).encode("utf-8")

    # 1. Upload CSV with mixed valid, duplicate, unit conversion, rejected, and outlier rows
    res = client.post(
        "/api/v1/admin/imports/upload",
        headers=headers,
        data={"source_name": unique_source, "source_code": unique_source},
        files={"file": ("ap_test.csv", csv_body, "text/csv")},
    )
    assert res.status_code == 201
    batch = res.json()
    assert batch["total_rows"] == 7
    assert batch["inserted_rows"] == 3  # Chili Red + Tomato (converted from kg) + Turmeric (flagged outlier)
    assert batch["duplicate_rows"] == 1
    assert batch["rejected_rows"] == 3  # bad-date, min>max, missing price
    assert batch["flagged_rows"] == 1   # > 250000 outlier

    # 2. Repeated import detects duplicates
    res2 = client.post(
        "/api/v1/admin/imports/upload",
        headers=headers,
        data={"source_name": unique_source, "source_code": unique_source},
        files={"file": ("ap_test.csv", csv_body, "text/csv")},
    )
    assert res2.status_code == 201
    assert res2.json()["inserted_rows"] == 0
    assert res2.json()["duplicate_rows"] == 4

    # 3. Inspect rejected records
    rec_res = client.get(
        f"/api/v1/admin/imports/{batch['id']}/records?status=rejected", headers=headers
    )
    assert rec_res.status_code == 200
    assert rec_res.json()["total"] == 3

    # 4. Missing required columns -> 422
    bad_csv = b"State,District\nAndhra Pradesh,Guntur\n"
    bad_res = client.post(
        "/api/v1/admin/imports/upload",
        headers=headers,
        files={"file": ("missing.csv", bad_csv, "text/csv")},
    )
    assert bad_res.status_code == 422

    # 5. Zip-slip security check -> 422
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w") as zf:
        zf.writestr("../evil.csv", "State,District,Market,Commodity,Arrival_Date,Modal_Price\n")
    zip_err = client.post(
        "/api/v1/admin/imports/upload",
        headers=headers,
        files={"file": ("evil.zip", zbuf.getvalue(), "application/zip")},
    )
    assert zip_err.status_code == 422

    # 6. Valid ZIP upload
    zbuf_ok = io.BytesIO()
    with zipfile.ZipFile(zbuf_ok, "w") as zf:
        zf.writestr(
            "ok.csv",
            "State,District,Market,Commodity,Arrival_Date,Modal_Price\nAndhra Pradesh,Krishna,Vijayawada APMC,Banana,17/12/2026,1850\n",
        )
    zip_ok = client.post(
        "/api/v1/admin/imports/upload",
        headers=headers,
        data={"source_name": unique_source, "source_code": unique_source},
        files={"file": ("ok.zip", zbuf_ok.getvalue(), "application/zip")},
    )
    assert zip_ok.status_code == 201
    assert zip_ok.json()["inserted_rows"] == 1


def test_admin_dashboard_users_audit_and_reports():
    headers = _admin_headers()

    dash = client.get("/api/v1/admin/dashboard", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["is_national_scope"] is True
    assert dash.json()["counts"]["daily_price_records"] > 0

    users = client.get("/api/v1/admin/users?limit=10", headers=headers)
    assert users.status_code == 200
    assert len(users.json()["items"]) >= 1

    audit = client.get("/api/v1/admin/audit-actions?limit=10", headers=headers)
    assert audit.status_code == 200
    assert "items" in audit.json()

    report = client.post(
        "/api/v1/admin/reports",
        headers=headers,
        json={"report_type": "daily_mandi_price", "format": "csv", "limit": 50},
    )
    assert report.status_code == 201
    dl = client.get(report.json()["download_url"], headers=headers)
    assert dl.status_code == 200
    assert "text/csv" in dl.headers["content-type"]
