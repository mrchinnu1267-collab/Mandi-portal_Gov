# Bharat Mandi Connect

**National Agricultural Market Price Intelligence & Farmer Assistance Portal**

> **Disclaimer:** Bharat Mandi Connect is an independent agricultural market information platform and is **not** an official Government of India service. Prices displayed are daily reported mandi snapshots (INR/quintal) sourced from public government open data APIs, not live auction feeds.

---

## Verified Government Data Sources

1. **Open Government Data Platform (data.gov.in)** — *Current Daily Price of Various Commodities from Various Markets (Mandi)* (`resource_id: 9ef84268-d588-465a-a308-a864a43d0070`).
   - Connector: `backend/app/integrations/ogd.py`
   - Synced **16,591** daily reported records across **18** paginated API pages into PostgreSQL.
2. **AGMARKNET 2.0 Last-Week Modal Price Report** (`api.agmarknet.gov.in/v1/prices-and-arrivals/commodity-price/lastweek`).
   - Connector: `backend/app/integrations/agmarknet.py`
   - Skips `NR`/non-reported tokens without interpolating missing days.

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Recharts, Leaflet + OpenStreetMap, React Hook Form + Zod, PWA Service Worker, 11 Indian languages.
- **Backend:** Python 3.14, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, Argon2 + JWT RBAC, ReportLab (PDF), OpenPyXL (XLSX).
- **Database:** PostgreSQL 17 (`bmc_dev` on port `5433` locally).

---

## Local Startup Commands

### 1. PostgreSQL (Local Cluster on Port 5433)
```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe" status -D "infrastructure\local-pg\data"
# If stopped:
& "C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe" start -D "infrastructure\local-pg\data" -l "infrastructure\local-pg\postgres.log"
```

### 2. Backend (FastAPI on Port 8000)
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

To run a manual OGD data sync or anomaly screening:
```powershell
.\.venv\Scripts\python.exe -m app.tasks.sync_cli ogd
.\.venv\Scripts\python.exe -m app.tasks.sync_cli anomalies
```

### 3. Frontend (Next.js on Port 3000)
```powershell
cd frontend
npm.cmd run dev
```

---

## Running Tests

### Backend Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend Typecheck & Production Build
```powershell
cd frontend
npm.cmd run typecheck
npm.cmd run build
```
