from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api import (
    admin,
    analytics,
    auth,
    commodities,
    farmer,
    imports,
    locations,
    mandis,
    prices,
    reports,
)
from app.core.config import get_settings
from app.core.database import SessionLocal, engine
from app.core.errors import error_body, install_error_handlers


settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Path(settings.reports_dir).mkdir(parents=True, exist_ok=True)
    scheduler = None
    if settings.enable_scheduler:
        from app.tasks.scheduler import start_scheduler

        scheduler = start_scheduler()
    yield
    if scheduler:
        scheduler.shutdown(wait=False)


app = FastAPI(
    title="MandiMitra API",
    version="2.0.0",
    description=(
        "MandiMitra agricultural market intelligence API for Indian farmers and agricultural departments. "
        "Operates on controlled dataset imports without external price API dependencies."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)
install_error_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    expose_headers=["X-Request-ID", "Content-Disposition", "Retry-After"],
    max_age=600,
)


@app.middleware("http")
async def security_and_request_id_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    request.state.request_id = request_id
    started = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(self), camera=(), microphone=()"
    response.headers["Cache-Control"] = response.headers.get("Cache-Control") or "no-store"
    if request.url.path.startswith("/api/"):
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if settings.is_production and request.url.scheme == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    response.headers["Server-Timing"] = f"app;dur={(time.perf_counter() - started) * 1000:.1f}"
    return response


@app.get("/", tags=["System"])
def root():
    return {
        "name": "MandiMitra API",
        "version": "2.0.0",
        "api_docs": "/docs",
        "health": "/health",
        "disclaimer": "Independent agricultural market intelligence platform. Uses controlled dataset imports; not an official Government of India service.",
    }


@app.get("/health", tags=["System"])
def health():
    db_ok = True
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    return JSONResponse(
        status_code=200 if db_ok else 503,
        content={
            "status": "ok" if db_ok else "degraded",
            "database": "ok" if db_ok else "unreachable",
            "environment": settings.environment,
            "checked_at": datetime.now(timezone.utc).isoformat(),
        },
    )


app.include_router(auth.router, prefix=settings.api_v1_prefix)
app.include_router(locations.router, prefix=settings.api_v1_prefix)
app.include_router(commodities.router, prefix=settings.api_v1_prefix)
app.include_router(mandis.router, prefix=settings.api_v1_prefix)
app.include_router(prices.router, prefix=settings.api_v1_prefix)
app.include_router(prices.calc_router, prefix=settings.api_v1_prefix)
app.include_router(farmer.router, prefix=settings.api_v1_prefix)
app.include_router(analytics.router, prefix=settings.api_v1_prefix)
app.include_router(admin.router, prefix=settings.api_v1_prefix)
app.include_router(imports.router, prefix=settings.api_v1_prefix)
app.include_router(reports.router, prefix=settings.api_v1_prefix)

