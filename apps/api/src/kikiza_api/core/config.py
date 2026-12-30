"""Environment-driven application settings (no hardcoded secrets)."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed configuration loaded from environment variables and optional .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    kikiza_env: Literal["development", "test", "production"] = "development"
    kikiza_api_host: str = "127.0.0.1"
    kikiza_api_port: int = Field(default=8000, ge=1, le=65535)
    kikiza_log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    kikiza_cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Optional at import/OpenAPI-export time; required for DB readiness and migrations.
    database_url: str | None = None
    database_connect_timeout_seconds: int = Field(default=3, ge=1, le=30)
    database_pool_size: int = Field(default=5, ge=1, le=50)
    database_max_overflow: int = Field(default=5, ge=0, le=50)
    database_pool_recycle_seconds: int = Field(default=300, ge=30, le=3600)

    # Session & cookie security (fail closed in production).
    kikiza_cookie_secure: bool = False
    kikiza_session_ttl_hours: int = Field(default=168, ge=1, le=720)  # 7 days
    kikiza_session_idle_hours: int = Field(default=24, ge=1, le=168)  # 24 hours
    kikiza_session_touch_interval_seconds: int = Field(default=300, ge=10, le=3600)  # 5 min
    kikiza_revoked_session_retention_days: int = Field(default=30, ge=1, le=365)

    # Argon2id parameters & concurrency bounding (measured on Python 3.14.10).
    kikiza_argon2_memory_kib: int = Field(default=65536, ge=19456, le=262144)  # 64 MiB default
    kikiza_argon2_time_cost: int = Field(default=3, ge=2, le=10)
    kikiza_argon2_parallelism: int = Field(default=4, ge=1, le=8)
    kikiza_argon2_max_concurrent: int = Field(
        default=4, ge=1, le=16
    )  # <= 256 MiB ceiling at 64 MiB
    kikiza_argon2_wait_timeout_seconds: float = Field(default=2.0, gt=0.05, le=10.0)

    # PostgreSQL-backed rate limits (no Redis).
    kikiza_rl_login_email_max: int = Field(default=10, ge=1, le=100)
    kikiza_rl_login_ip_max: int = Field(default=30, ge=1, le=500)
    kikiza_rl_login_window_seconds: int = Field(default=900, ge=10, le=86400)  # 15 min
    kikiza_rl_register_ip_max: int = Field(default=5, ge=1, le=100)
    kikiza_rl_register_window_seconds: int = Field(default=3600, ge=10, le=86400)  # 1 hour
    kikiza_rl_change_pw_user_max: int = Field(default=5, ge=1, le=50)
    kikiza_rl_change_pw_window_seconds: int = Field(default=900, ge=10, le=86400)
    kikiza_rl_practice_check_ip_max: int = Field(default=60, ge=1, le=1000)
    kikiza_rl_practice_check_window_seconds: int = Field(default=60, ge=10, le=3600)
    kikiza_rl_ai_tutor_per_min: int = Field(default=15, ge=1, le=120)
    kikiza_rl_ai_tutor_per_day: int = Field(default=100, ge=1, le=2000)
    kikiza_rl_ai_tutor_max_chars: int = Field(default=4000, ge=100, le=16000)

    # Publication policy gate: students normally see ONLY approved/published content.
    # Local authored preview allows isolated non-production integration testing of
    # draft/needs_review original content — fails closed in production!
    kikiza_allow_local_authored_preview: bool = False

    # Optional grounded AI tutor configuration (defaults to offline deterministic mode).
    kikiza_ai_provider: Literal["offline", "openai_compatible", "gemini"] = "offline"
    kikiza_ai_api_key: str | None = Field(default=None, repr=False)
    kikiza_ai_model: str | None = None
    kikiza_ai_base_url: str | None = None
    kikiza_ai_timeout_seconds: float = Field(default=10.0, ge=1.0, le=30.0)
    gemini_api_key: str | None = Field(default=None, repr=False)
    google_api_key: str | None = Field(default=None, repr=False)
    gemini_model: str = "gemini-2.5-flash"

    # KIKIZA LIVE execution safety gates (DISABLED by default — plain Docker runc is dev-only!).
    kikiza_execution_enabled: bool = False
    kikiza_hardened_runtime_confirmed: bool = False
    kikiza_worker_token: str | None = None
    kikiza_exec_rate_limit_per_min: int = Field(default=10, ge=1, le=120)
    kikiza_exec_max_active_per_user: int = Field(default=2, ge=1, le=10)
    kikiza_exec_max_sse_per_user: int = Field(default=4, ge=1, le=20)
    kikiza_exec_lease_seconds: int = Field(default=20, ge=5, le=120)
    kikiza_exec_max_attempts: int = Field(default=2, ge=1, le=2)
    kikiza_exec_worker_heartbeat_ttl_seconds: int = Field(default=30, ge=5, le=300)
    kikiza_exec_sse_heartbeat_seconds: float = Field(default=15.0, ge=1.0, le=60.0)
    kikiza_exec_sse_max_seconds: float = Field(default=60.0, ge=5.0, le=300.0)

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.kikiza_cors_origins.split(",") if origin.strip()]

    @property
    def session_cookie_name(self) -> str:
        """Use the strict ``__Host-`` prefix whenever Secure cookies are enabled."""
        return "__Host-kikiza_session" if self.kikiza_cookie_secure else "kikiza_session"

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str | None) -> str | None:
        """Require explicit ``postgresql+psycopg://`` scheme (no bare ``postgresql://``)."""
        if value is None or value == "":
            return None
        if not value.startswith("postgresql+psycopg://"):
            msg = "DATABASE_URL must explicitly use the postgresql+psycopg:// scheme"
            raise ValueError(msg)
        return value

    @model_validator(mode="after")
    def validate_production_security(self) -> Settings:
        """Fail closed when production configuration weakens cookie/origin guarantees."""
        if self.kikiza_session_idle_hours > self.kikiza_session_ttl_hours:
            msg = "KIKIZA_SESSION_IDLE_HOURS must not exceed KIKIZA_SESSION_TTL_HOURS"
            raise ValueError(msg)
        if self.kikiza_env == "production":
            if not self.kikiza_cookie_secure:
                msg = "KIKIZA_COOKIE_SECURE must be true when KIKIZA_ENV=production"
                raise ValueError(msg)
            origins = self.cors_origins_list
            if not origins:
                msg = "KIKIZA_CORS_ORIGINS must define at least one HTTPS origin in production"
                raise ValueError(msg)
            for origin in origins:
                if origin == "*" or not origin.startswith("https://"):
                    msg = (
                        "KIKIZA_CORS_ORIGINS must contain only explicit https:// origins "
                        "in production"
                    )
                    raise ValueError(msg)
            if self.kikiza_allow_local_authored_preview:
                msg = (
                    "KIKIZA_ALLOW_LOCAL_AUTHORED_PREVIEW cannot be true when KIKIZA_ENV=production"
                )
                raise ValueError(msg)
            if self.kikiza_execution_enabled and not self.kikiza_hardened_runtime_confirmed:
                msg = (
                    "KIKIZA_EXECUTION_ENABLED cannot be true in production without "
                    "KIKIZA_HARDENED_RUNTIME_CONFIRMED=true (plain Docker runc is dev-only)"
                )
                raise ValueError(msg)
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached settings instance (clear cache in tests if env changes)."""
    return Settings()
