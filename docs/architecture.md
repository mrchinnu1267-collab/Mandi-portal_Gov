# Bharat Mandi Connect — Architecture Overview

## 1. System Architecture
- **Frontend (`frontend/`)**: Next.js 15 App Router SPA/PWA with client-side offline caching (`localStorage` + `public/sw.js`), 11-language i18n (`src/i18n/translations.ts`), Recharts historical visualizations, and Leaflet + OpenStreetMap interactive mandi mapping.
- **Backend (`backend/app/`)**: FastAPI REST API (`/api/v1/*`) with Argon2 password hashing, HS256 JWT authentication, role-based access control (`public_user`, `farmer`, `mandi_officer`, `district_officer`, `state_admin`, `central_admin`, `super_admin`), and jurisdiction scoping.
- **Database (`PostgreSQL 17`)**: Normalized 20+ table schema (`states`, `districts`, `mandis`, `commodities`, `commodity_varieties`, `data_sources`, `mandi_prices`, `price_history`, `market_arrivals`, `users`, `user_profiles`, `roles`, `permissions`, `farmer_favorites`, `price_alerts`, `notifications`, `synchronization_logs`, `administrative_actions`, `price_corrections`, `anomaly_alerts`, `reports`).

## 2. Government Data Integration Strategy
- **OGD Connector (`app/integrations/ogd.py`)**: Paginated JSON ingestion from `api.data.gov.in` with exponential-backoff retries, strict `Decimal` price validation, duplicate detection, and `SynchronizationLog` persistence.
- **AGMARKNET Connector (`app/integrations/agmarknet.py`)**: Fetches 7-day modal prices from AGMARKNET 2.0 public endpoint without automating CAPTCHA-gated endpoints or interpolating missing `NR` days.
- **Auditability**: Manual admin price corrections are stored in `price_corrections` and `administrative_actions` without silently overwriting original `data_sources` records.
