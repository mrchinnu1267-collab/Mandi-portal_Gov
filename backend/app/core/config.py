from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(BACKEND_DIR / ".env", PROJECT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Bharat Mandi Connect API"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "postgresql+psycopg://postgres@127.0.0.1:5433/bmc_dev"

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        if isinstance(value, str):
            if value.startswith("postgres://"):
                return "postgresql+psycopg://" + value[len("postgres://") :]
            if value.startswith("postgresql://"):
                return "postgresql+psycopg://" + value[len("postgresql://") :]
        return value

    jwt_secret: str = "dev-only-secret-change-me-to-a-long-random-value"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 480

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    frontend_url: str = "http://localhost:3000"

    ogd_api_key: str = ""
    ogd_resource_id: str = "9ef84268-d588-465a-a308-a864a43d0070"
    ogd_base_url: str = "https://api.data.gov.in/resource"
    ogd_page_size: int = 1000
    ogd_sync_max_pages: int = 50
    sync_request_timeout_seconds: int = 90
    sync_max_retries: int = 4

    agmarknet_base_url: str = "https://api.agmarknet.gov.in/v1"
    agmarknet_user_agent: str = "BharatMandiConnect/1.0 (development pilot; contact: data-team@example.org)"
    agmarknet_lastweek_limit: int = 80

    enable_scheduler: bool = False
    scheduler_hour_ist: int = 20
    scheduler_minute_ist: int = 0

    anomaly_z_threshold: float = 3.5
    anomaly_min_observations: int = 5
    anomaly_min_history: int = 5
    anomaly_day_change_pct: float = 35.0

    auth_rate_limit_per_minute: int = 60
    expose_reset_token: bool = False
    reset_token_expire_minutes: int = 30

    reports_dir: str = str(BACKEND_DIR / "generated_reports")
    admin_seed_password: str = "Admin@12345"
    farmer_seed_password: str = "Farmer@12345"

    @property
    def cors_origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()

