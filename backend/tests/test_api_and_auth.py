from __future__ import annotations

from datetime import date
from decimal import Decimal
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.database import SessionLocal
from app.integrations.agmarknet import parse_lastweek_payload
from app.integrations.ogd import OGDCurrentDailyPriceProvider
from app.main import app
from app.models import Commodity, Mandi, User


client = TestClient(app)


def test_health_and_root():
    r_root = client.get("/")
    assert r_root.status_code == 200
    assert "Bharat Mandi Connect" in r_root.json()["name"]

    r_health = client.get("/health")
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "ok"


def test_public_market_endpoints():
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


def test_calculator_estimate():
    resp = client.post(
        "/api/v1/calculator/estimate",
        json={
            "quantity": 500,
            "unit": "kg",
            "expected_price_per_quintal": 2400,
            "transport_cost": 400,
            "handling_cost": 100,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["quantity_quintals"] == 5.0
    assert data["gross_selling_value"] == 12000.0
    assert data["estimated_net_proceeds"] == 11500.0
    assert data["is_estimate"] is True


def test_farmer_auth_rbac_and_alerts():
    unique_email = f"pytest_farmer_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Pytest Farmer",
            "email": unique_email,
            "password": "TestPassword@123",
            "preferred_language": "hi",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    try:
        # Farmer cannot access admin endpoints
        admin_resp = client.get("/api/v1/admin/dashboard", headers=headers)
        assert admin_resp.status_code == 403

        anomalies_resp = client.get("/api/v1/analytics/anomalies", headers=headers)
        assert anomalies_resp.status_code == 403

        # Farmer can read profile and create/delete a price alert
        me = client.get("/api/v1/farmer/profile", headers=headers)
        assert me.status_code == 200
        assert me.json()["profile"]["preferred_language"] == "hi"

        with SessionLocal() as db:
            commodity = db.scalar(select(Commodity).limit(1))
            assert commodity is not None
            cid = commodity.id

        alert = client.post(
            "/api/v1/farmer/price-alerts",
            headers=headers,
            json={
                "commodity_id": cid,
                "condition": "above",
                "target_price": 3000,
            },
        )
        assert alert.status_code == 201
        alert_id = alert.json()["id"]

        delete_resp = client.delete(f"/api/v1/farmer/price-alerts/{alert_id}", headers=headers)
        assert delete_resp.status_code == 200
    finally:
        with SessionLocal() as db:
            u = db.scalar(select(User).where(User.email == unique_email))
            if u:
                db.delete(u)
                db.commit()


def test_admin_dashboard_and_report_generation():
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "central@demo.bharatmandi.local", "password": "Admin@12345"},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    dash = client.get("/api/v1/admin/dashboard", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["is_national_scope"] is True
    assert dash.json()["counts"]["daily_price_records"] > 0

    anomalies = client.get("/api/v1/analytics/anomalies?limit=5", headers=headers)
    assert anomalies.status_code == 200
    assert "items" in anomalies.json()

    report = client.post(
        "/api/v1/admin/reports",
        headers=headers,
        json={"report_type": "daily_mandi_price", "format": "csv", "limit": 50},
    )
    assert report.status_code == 201
    download_url = report.json()["download_url"]
    dl = client.get(download_url, headers=headers)
    assert dl.status_code == 200
    assert "text/csv" in dl.headers["content-type"]


def test_ogd_and_agmarknet_normalization():
    rec, err = OGDCurrentDailyPriceProvider._normalize(
        {
            "state": "Andhra Pradesh",
            "district": "Prakasam",
            "market": "Santhamaguluru APMC",
            "commodity": "Paddy",
            "variety": "B P T",
            "grade": "FAQ",
            "arrival_date": "17/12/2026",
            "min_price": "2100",
            "max_price": "2300",
            "modal_price": "2200",
        }
    )
    assert err is None
    assert rec is not None
    assert rec.modal_price == Decimal("2200.00")
    assert rec.market_date == date(2026, 12, 17)

    bad_rec, bad_err = OGDCurrentDailyPriceProvider._normalize(
        {
            "state": "Andhra Pradesh",
            "district": "Prakasam",
            "market": "Test APMC",
            "commodity": "Paddy",
            "arrival_date": "17/12/2026",
            "min_price": "2500",
            "max_price": "2100",
            "modal_price": "2200",
        }
    )
    assert bad_rec is None
    assert bad_err == "min_price exceeds max_price"

    rows = parse_lastweek_payload(
        {
            "columns": [{"key": "2026-12-16"}, {"key": "2026-12-17"}],
            "data": [
                {
                    "variety": "Desi",
                    "unitOfPrice": "Rs/Quintal",
                    "2026-12-16": "NR",
                    "2026-12-17": "2450",
                }
            ],
        }
    )
    assert len(rows) == 1
    assert rows[0]["modal_price"] == Decimal("2450.00")
