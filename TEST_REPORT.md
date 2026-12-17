# TEST REPORT — MandiMitra

**Date:** 2026-12-17  
**Backend:** FastAPI + PostgreSQL 17 (`alembic` head `b355eb396124`)  
**Frontend:** Next.js 15.1.6 (`output: "export"`)

## 1. Automated Backend Tests (`pytest -v`)
Executed `.\.venv\Scripts\python.exe -m pytest -v` in `backend/`:
- **Result:** **6/6 PASSED** (0 failed, 3.13s)
- Covered suites:
  1. `test_health_and_root`: Verified `/` (`MandiMitra API`) and `/health` (`ok`).
  2. `test_public_market_and_intelligence_endpoints`: Verified `/locations/states`, `/commodities`, `/prices`, `/prices/compare`, `/prices/history`, and `/analytics/intelligence`.
  3. `test_calculator_estimate`: Verified kg-to-quintal conversion, gross value, transport/handling/other costs, and `is_estimate: true`.
  4. `test_farmer_auth_rbac_alerts_and_saved_comparisons`: Verified farmer registration in Telugu (`te`), RBAC `403` blocks on `/admin/dashboard`, `/analytics/anomalies`, and `/admin/imports/upload`, percentage-increase alert creation, and saved comparison CRUD.
  5. `test_controlled_csv_and_zip_imports_and_security`: Verified CSV upload with valid rows, unit conversion (`INR/kg` → `INR/quintal`), in-batch duplicate detection, repeated-import duplicate detection, rejected rows (`bad-date`, `min > max`, missing price), outlier flagging (`> 250000`), missing-column `422` rejection, zip-slip `../evil.csv` `422` rejection, and valid `.zip` archive import.
  6. `test_admin_dashboard_users_audit_and_reports`: Verified admin overview, user list, audit actions, and CSV report generation + download.

## 2. Frontend TypeScript & Production Build
Executed `npm.cmd run typecheck` and `npm.cmd run build` in `frontend/`:
- **Typecheck (`tsc --noEmit`)**: Passed with 0 errors.
- **Static Export (`next build`)**: Passed, generating all **19** static routes (`/`, `/about`, `/admin`, `/alerts`, `/calculator`, `/compare`, `/forgot-password`, `/intelligence`, `/login`, `/my-crops`, `/nearby`, `/offline`, `/prices`, `/profile`, `/register`, `/trends`, `/_not-found`).
