"""Async SQLAlchemy 2.x engine and session factory using psycopg v3."""

import logging
from collections.abc import AsyncGenerator
from typing import Literal

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from kikiza_api.core.config import Settings, get_settings

logger = logging.getLogger("kikiza_api.db")

DatabaseStatus = Literal["connected", "unavailable", "not_configured"]

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def init_engine(settings: Settings | None = None) -> AsyncEngine | None:
    """Create the shared async engine if DATABASE_URL is configured."""
    global _engine, _session_factory
    cfg = settings or get_settings()
    if cfg.database_url is None:
        _engine = None
        _session_factory = None
        return None

    _engine = create_async_engine(
        cfg.database_url,
        pool_pre_ping=True,
        pool_recycle=cfg.database_pool_recycle_seconds,
        pool_size=cfg.database_pool_size,
        max_overflow=cfg.database_max_overflow,
        connect_args={"connect_timeout": cfg.database_connect_timeout_seconds},
    )
    _session_factory = async_sessionmaker(bind=_engine, expire_on_commit=False)
    return _engine


async def dispose_engine() -> None:
    """Dispose the shared async engine on shutdown."""
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
        _engine = None
        _session_factory = None


def get_session_factory() -> async_sessionmaker[AsyncSession] | None:
    return _session_factory


async def get_db_session() -> AsyncGenerator[AsyncSession]:
    """FastAPI dependency yielding an AsyncSession once DATABASE_URL is configured."""
    if _session_factory is None:
        raise RuntimeError("Database is not configured (DATABASE_URL is missing)")
    async with _session_factory() as session:
        yield session


async def check_database_connection() -> DatabaseStatus:
    """Run a lightweight SELECT 1 probe without leaking connection details."""
    if _engine is None:
        return "not_configured"
    try:
        async with _engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return "connected"
    except Exception as exc:
        logger.warning("Database connectivity probe failed: %s", type(exc).__name__)
        return "unavailable"
