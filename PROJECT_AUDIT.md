# PROJECT AUDIT — MandiMitra (formerly Bharat Mandi Connect)

## 1. Repository & Stack Inventory
- **Frontend (`frontend/`)**: Next.js 15.1.6 (App Router, `output: "export"`), React 19, TypeScript 5.7, Tailwind CSS v4, Recharts, Leaflet, React Hook Form + Zod, Lucide React, PWA Service Worker (`public/sw.js`).
- **Backend (`backend/`)**: Python 3.14, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic (`98decba9fb3e_initial_schema`), Argon2 (`argon2-cffi`), PyJWT, ReportLab (PDF), OpenPyXL (XLSX), Pytest.
- **Database**: PostgreSQL 17 (`bmc_dev` locally on port `5433`; `bharat-mandi-db` on Render in production).

## 2. Existing Features & Working Components
- **Database Schema**: 24 tables (`users`, `user_profiles`, `roles`, `permissions`, `role_permissions`, `states`, `districts`, `mandis`, `commodities`, `commodity_varieties`, `data_sources`, `mandi_prices`, `price_history`, `market_arrivals`, `farmer_favorites`, `price_alerts`, `notifications`, `synchronization_logs`, `administrative_actions`, `anomaly_alerts`, `reports`, `password_reset_tokens`, `price_corrections`).
- **Authentication & RBAC**: Argon2 password hashing, JWT bearer tokens, 7 roles (`public_user`, `farmer`, `mandi_officer`, `district_officer`, `state_admin`, `central_admin`, `super_admin`), backend scope enforcement.
- **Farmer Pages**: Dashboard (`/`), Mandi Prices (`/prices`), Compare Mandis (`/compare`), Nearby Mandis (`/nearby`), Calculator (`/calculator`), Price Trends (`/trends`), Price Alerts (`/alerts`), Profile (`/profile`), Auth pages (`/login`, `/register`, `/forgot-password`), Offline (`/offline`).
- **Admin Features**: Overview dashboard, anomaly screening & review, CSV/XLSX/PDF report generation, mandi creation.

## 3. Gaps, Issues & Architectural Misalignments Found
1. **External API Dependency (Critical)**:
   - `backend/app/api/admin.py` and `backend/app/tasks/sync_cli.py` rely on `api.data.gov.in` (`OGD_API_KEY`) and `agmarknet.gov.in`.
   - `frontend/src/components/MandiImage.tsx` makes client-side calls to `commons.wikimedia.org`, `nominatim.openstreetmap.org`, and `server.arcgisonline.com`.
   - **Required**: MandiMitra must work **without external APIs** using a controlled CSV/ZIP dataset upload & validation engine.
2. **Missing Controlled Dataset Import System**:
   - No `import_batches` or `raw_import_records` tables.
   - No CSV/ZIP upload endpoint, configurable column mapping, row-level validation/quarantine report, or duplicate/failed/flagged record inspector.
3. **Missing Navigation & Pages**:
   - Missing `/intelligence` (Market Intelligence), `/my-crops` (My Crops & Saved Comparisons), and `/about` (About / Data Sources).
   - Missing admin UI tabs for dataset upload, import reports, user management, data source management, and audit logs.
4. **Alert Types Incomplete**:
   - `price_alerts` only supports `above` and `below` target price; missing percentage increase, percentage decrease, and new price record alert types.
5. **Andhra Pradesh & Telugu Completeness**:
   - Existing `translations.ts` has partial Telugu coverage; missing Telugu translations for many farmer labels, error messages, and new pages.
   - Local mandis lack static coordinates (`0` of `4,178` mandis had coordinates), limiting distance comparison.
6. **Selling Calculator Persistence**:
   - Calculator computes estimates statelessly without saving `selling_estimates` history for logged-in farmers.

## 4. Security & Reliability Observations
- `.gitignore` properly excludes `.env`, `.env.local`, `.venv`, `node_modules`, and `local-pg`.
- `backend/app/core/config.py` normalizes `postgres://` and `postgresql://` to `postgresql+psycopg://`.
- File upload validation, ZIP-slip/zip-bomb protection, and size limits must be enforced on the new CSV/ZIP import endpoint.
