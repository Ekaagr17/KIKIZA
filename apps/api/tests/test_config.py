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
