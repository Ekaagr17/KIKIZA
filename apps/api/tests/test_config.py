"""Configuration validation unit tests."""

import pytest
from pydantic import ValidationError

from kikiza_api.core.config import Settings


def test_accepts_valid_psycopg_database_url() -> None:
    cfg = Settings(
        _env_file=None,
        database_url="postgresql+psycopg://kikiza:secret@127.0.0.1:5432/kikiza",
    )
    assert cfg.database_url == "postgresql+psycopg://kikiza:secret@127.0.0.1:5432/kikiza"


def test_empty_database_url_normalizes_to_none() -> None:
    cfg = Settings(_env_file=None, database_url="")
    assert cfg.database_url is None


@pytest.mark.parametrize(
    "bad_url",
    [
        "postgresql://kikiza:secret@127.0.0.1:5432/kikiza",
        "postgres://kikiza:secret@127.0.0.1:5432/kikiza",
        "sqlite:///./local.db",
        "mysql+pymysql://kikiza:secret@127.0.0.1:3306/kikiza",
    ],
)
def test_rejects_unsupported_database_scheme(bad_url: str) -> None:
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        Settings(_env_file=None, database_url=bad_url)


def test_cors_origins_list_trims_and_ignores_blanks() -> None:
    cfg = Settings(_env_file=None, kikiza_cors_origins=" http://a.local , , http://b.local ")
    assert cfg.cors_origins_list == ["http://a.local", "http://b.local"]


def test_production_guard_accepts_secure_https_config_with_exec_disabled() -> None:
    cfg = Settings(
        _env_file=None,
        kikiza_env="production",
        kikiza_cookie_secure=True,
        kikiza_cors_origins="https://kikiza.app",
        kikiza_execution_enabled=False,
        kikiza_allow_local_authored_preview=False,
    )
    assert cfg.session_cookie_name == "__Host-kikiza_session"
    assert cfg.database_pool_size == 5
    assert cfg.database_max_overflow == 5
    assert cfg.database_pool_recycle_seconds == 300
    assert cfg.kikiza_rl_ai_tutor_per_min == 15
    assert cfg.kikiza_rl_ai_tutor_per_day == 100


def test_production_guard_rejects_insecure_cookie_and_wildcard_cors() -> None:
    with pytest.raises(ValidationError, match="KIKIZA_COOKIE_SECURE"):
        Settings(
            _env_file=None,
            kikiza_env="production",
            kikiza_cookie_secure=False,
            kikiza_cors_origins="https://kikiza.app",
        )
    with pytest.raises(ValidationError, match="KIKIZA_CORS_ORIGINS"):
        Settings(
            _env_file=None,
            kikiza_env="production",
            kikiza_cookie_secure=True,
            kikiza_cors_origins="*",
        )
    with pytest.raises(ValidationError, match="KIKIZA_CORS_ORIGINS"):
        Settings(
            _env_file=None,
            kikiza_env="production",
            kikiza_cookie_secure=True,
            kikiza_cors_origins="http://insecure.example.com",
        )
    with pytest.raises(ValidationError, match="KIKIZA_EXECUTION_ENABLED"):
        Settings(
            _env_file=None,
            kikiza_env="production",
            kikiza_cookie_secure=True,
            kikiza_cors_origins="https://kikiza.app",
            kikiza_execution_enabled=True,
            kikiza_hardened_runtime_confirmed=False,
        )
