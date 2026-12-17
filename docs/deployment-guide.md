# Bharat Mandi Connect — Production Deployment Guide

Your repository is live on GitHub at:
`https://github.com/mrchinnu1267-collab/Mandi-portal_Gov.git`

## 1. Deploy Backend + PostgreSQL on Render (using `render.yaml`)
1. Sign in to [Render](https://render.com/) with your GitHub account.
2. Click **New + → Blueprint** and select `mrchinnu1267-collab/Mandi-portal_Gov`.
3. Render will detect `render.yaml` and create:
   - `bharat-mandi-db` (PostgreSQL)
   - `bharat-mandi-connect-api` (FastAPI backend)
4. When prompted for environment variables, set:
   - `OGD_API_KEY`: your `data.gov.in` API key
   - `CORS_ORIGINS`: your Vercel frontend URL (e.g., `https://mandi-portal-gov.vercel.app`)
   - `FRONTEND_URL`: your Vercel frontend URL
5. After deployment, run one initial OGD sync from the Render Shell (or via `/admin` logged in as `central@demo.bharatmandi.local`):
   ```bash
   python -m app.tasks.sync_cli ogd
   python -m app.tasks.sync_cli anomalies
   ```

> **Note:** On Render, if `DATABASE_URL` starts with `postgres://` or `postgresql://`, SQLAlchemy + `psycopg` works best with `postgresql+psycopg://...`. Update `DATABASE_URL` if needed or use Supabase PostgreSQL (`postgresql+psycopg://...`).

## 2. Deploy Frontend on Vercel
1. Sign in to [Vercel](https://vercel.com/) with your GitHub account.
2. Click **Add New → Project** and import `mrchinnu1267-collab/Mandi-portal_Gov`.
3. Set **Root Directory** to `frontend`.
4. Add Environment Variables:
   - `NEXT_PUBLIC_API_URL` = `https://bharat-mandi-connect-api.onrender.com` (your Render backend URL)
   - `NEXT_PUBLIC_OSM_TILE_URL` = `https://tile.openstreetmap.org/{z}/{x}/{y}.png`
5. Click **Deploy**.
6. Copy your live Vercel URL and set it in Render's `CORS_ORIGINS` and `FRONTEND_URL` environment variables.
