# DEPLOYMENT GUIDE — MandiMitra

## Architecture
- **Backend + PostgreSQL**: Render (`https://mandi-portal-gov.onrender.com`, `bharat-mandi-db`)
- **Frontend (Static Export)**: Cloudflare Pages (`https://bharat-mandi-connect.pages.dev`)
- **External Price APIs**: None required. Core price ingestion uses the controlled CSV/ZIP dataset upload engine (`/admin` → **Dataset Imports**).

## 1. Environment Variables

### Backend (`backend/.env.example`)
- `ENVIRONMENT=production`
- `DATABASE_URL=postgresql+psycopg://<user>:<password>@<host>:<port>/<db>` (auto-normalizes `postgres://` and `postgresql://`)
- `JWT_SECRET=<32+ char random secret>`
- `CORS_ORIGINS=https://bharat-mandi-connect.pages.dev`
- `FRONTEND_URL=https://bharat-mandi-connect.pages.dev`
- `ENABLE_SCHEDULER=false`
- `EXPOSE_RESET_TOKEN=false`

### Frontend (`frontend/.env.example`)
- `NEXT_PUBLIC_API_URL=https://mandi-portal-gov.onrender.com`
- `NEXT_PUBLIC_OSM_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png`

## 2. Database Migrations & Seed
```bash
cd backend
alembic upgrade head
python -m app.tasks.seed_demo
```

## 3. Sample Dataset Import
A clearly labelled synthetic sample dataset for Andhra Pradesh is provided at:
`data/samples/andhra_pradesh_mandi_sample.csv`
Upload it from **Admin Dashboard → Dataset Imports** (or `POST /api/v1/admin/imports/upload`).

## 4. Backup & Rollback
- **Database Backup**: Use `pg_dump` or Render PostgreSQL automated backups before running migrations.
- **Migration Rollback**: `alembic downgrade -1` in `backend/`.
- **Frontend Rollback**: Re-activate any previous deployment in Cloudflare Pages dashboard.
- **Backend Rollback**: Re-deploy the previous commit in Render dashboard.
