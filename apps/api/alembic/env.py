"""Alembic migration environment (baseline, zero speculative tables).

Uses synchronous psycopg v3 connections so migrations run identically on Windows
(without ProactorEventLoop conflicts) and Linux CI/production.
"""

from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

from kikiza_api.core.config import get_settings
from kikiza_api.db.base import Base
from kikiza_api.modules.assessments import models as _assessments_models  # noqa: F401
from kikiza_api.modules.auth import lifecycle as _auth_lifecycle_models  # noqa: F401
from kikiza_api.modules.auth import models as _auth_models  # noqa: F401
from kikiza_api.modules.curriculum import models as _curriculum_models  # noqa: F401
from kikiza_api.modules.execution import models as _execution_models  # noqa: F401
from kikiza_api.modules.gamification import models as _gamification_models  # noqa: F401
from kikiza_api.modules.practice import models as _practice_models  # noqa: F401
from kikiza_api.modules.progress import models as _progress_models  # noqa: F401
from kikiza_api.modules.revision import models as _revision_models  # noqa: F401

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def _get_database_url() -> str:
    url = get_settings().database_url
    if not url:
        raise RuntimeError(
            "DATABASE_URL must be set in environment or apps/api/.env to run Alembic migrations."
        )
    return url


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode without a live database connection."""
    context.configure(
        url=_get_database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations online using a synchronous NullPool psycopg v3 engine."""
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = _get_database_url()

    connectable = engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    try:
        with connectable.connect() as connection:
            context.configure(
                connection=connection,
                target_metadata=target_metadata,
                compare_type=True,
            )
            with context.begin_transaction():
                context.run_migrations()
    finally:
        connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
