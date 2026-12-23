"""Shared pytest fixtures for PRAXIS API tests."""

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from praxis_api.core.config import Settings, get_settings
from praxis_api.main import create_app


@pytest.fixture
def test_settings() -> Settings:
    return Settings(
        _env_file=None,
        praxis_env="test",
        praxis_log_level="WARNING",
        praxis_cors_origins="http://localhost:3000",
        database_url=None,
    )


@pytest.fixture
async def client(test_settings: Settings) -> AsyncIterator[AsyncClient]:
    get_settings.cache_clear()
    app = create_app(test_settings)
    async with (
        app.router.lifespan_context(app),
        AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as async_client,
    ):
        yield async_client
    get_settings.cache_clear()
