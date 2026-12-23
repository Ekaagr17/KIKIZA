"""Environment-driven application settings (no hardcoded secrets)."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed configuration loaded from environment variables and optional .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    praxis_env: Literal["development", "test", "production"] = "development"
    praxis_api_host: str = "127.0.0.1"
    praxis_api_port: int = Field(default=8000, ge=1, le=65535)
    praxis_log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    praxis_cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Optional at import/OpenAPI-export time; required for DB readiness and migrations.
    database_url: str | None = None
    database_connect_timeout_seconds: int = Field(default=3, ge=1, le=30)

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.praxis_cors_origins.split(",") if origin.strip()]

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str | None) -> str | None:
        """Require explicit ``postgresql+psycopg://`` scheme (no bare ``postgresql://``).

        SQLAlchemy 2.x defaults bare ``postgresql://`` URLs to ``psycopg2``, which is
        not installed. Requiring the explicit driver scheme prevents silent runtime
        failures.
        """
        if value is None or value == "":
            return None
        if not value.startswith("postgresql+psycopg://"):
            msg = "DATABASE_URL must explicitly use the postgresql+psycopg:// scheme"
            raise ValueError(msg)
        return value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance (clear cache in tests if env changes)."""
    return Settings()
