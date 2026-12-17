# IMPLEMENTATION PLAN — MandiMitra

## Prioritized Phases
1. **Phase 1–2 (Audit & Plan)**: Document audit (`PROJECT_AUDIT.md`), plan (`IMPLEMENTATION_PLAN.md`), and schema (`DATABASE_DESIGN.md`).
2. **Phase 4–5 (Database & Dataset Import Engine)**:
   - Add Alembic migration for `import_batches`, `raw_import_records`, `saved_comparisons`, `selling_estimates`, `mandi_prices.import_batch_id`, `mandi_prices.validation_flags`, and `price_alerts` (`alert_type`, `threshold_pct`, `reference_price`).
   - Build `app/services/import_service.py`: safe CSV/ZIP parser (max 15 MB, zip-slip protection), configurable column mapping, unit normalization, `min <= modal <= max` validation, duplicate detection, statistical outlier flagging, and full `RawImportRecord` + `ImportBatch` persistence.
   - Seed Andhra Pradesh mandis with verified static coordinates and create `data/samples/andhra_pradesh_mandi_sample.csv` (clearly labelled synthetic sample for testing/demo).
3. **Phase 7 (Backend Admin, Intelligence & Farmer APIs)**:
   - `app/api/imports.py`: Upload CSV/ZIP, list batches, inspect batch details, filter valid/duplicate/rejected/flagged rows.
   - `app/api/admin.py`: Add user management, audit log viewer, data source management, commodity creation, and price record review; remove external API dependency from core sync.
   - `app/api/analytics.py` & `analytics_service.py`: Add `GET /api/v1/analytics/intelligence` with traceable insights.
   - `app/api/farmer.py` & `alert_service.py`: Add `saved-comparisons`, `selling-estimates`, and percentage/new-record alert evaluation.
4. **Phase 3, 6, 8 (Frontend UI/UX & Telugu/English)**:
   - Rebrand to **MandiMitra** across `AppShell.tsx`, `layout.tsx`, `manifest.json`, and `translations.ts`.
   - Implement 9-item navigation (`Home`, `Mandi Prices`, `Compare Mandis`, `Price Trends`, `Market Intelligence`, `My Crops`, `Price Alerts`, `About / Data Sources`, `Admin Dashboard`).
   - Replace external image/phone API calls in `MandiImage.tsx` with local offline-safe SVG/badge components.
   - Complete English & Telugu (`te`) translations for all pages, forms, and errors.
5. **Phase 9–10 (Security, Performance & Testing)**:
   - Expand `pytest` suite to cover functional, data import (CSV, ZIP, malformed, duplicates, outliers, units), and security tests.
   - Run `tsc --noEmit` and `next build`.
6. **Phase 11–13 (Deployment & Verification)**:
   - Update `DEPLOYMENT_GUIDE.md` and `TEST_REPORT.md`.
   - Push to GitHub, deploy backend to Render, deploy frontend to Cloudflare Pages, run migrations, import sample dataset, and verify live production URLs.
