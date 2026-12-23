"""Idempotent maintenance CLI to purge expired sessions and stale rate-limit buckets.

Intended to be executed manually or via an external cron/scheduled job in production.
Does not run a background daemon inside the FastAPI process.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import create_engine, delete, or_
from sqlalchemy.orm import Session

from praxis_api.core.config import get_settings
from praxis_api.modules.auth.models import AuthRateLimitBucket, UserSession


def cleanup_auth_state(
    session: Session,
    *,
    now: datetime | None = None,
    revoked_retention_days: int = 30,
    rate_limit_retention_hours: int = 24,
) -> dict[str, int]:
    """Delete expired/old-revoked sessions and obsolete rate-limit buckets."""
    ts = now or datetime.now(UTC)
    revoked_cutoff = ts - timedelta(days=revoked_retention_days)
    bucket_cutoff = ts - timedelta(hours=rate_limit_retention_hours)

    sessions_result = session.execute(
        delete(UserSession).where(
            or_(
                UserSession.expires_at < ts,
                UserSession.revoked_at < revoked_cutoff,
            )
        )
    )
    buckets_result = session.execute(
        delete(AuthRateLimitBucket).where(
            or_(
                AuthRateLimitBucket.locked_until.is_(None),
                AuthRateLimitBucket.locked_until < ts,
            ),
            AuthRateLimitBucket.window_started_at < bucket_cutoff,
        )
    )
    session.commit()
    return {
        "sessions_deleted": int(sessions_result.rowcount or 0),  # type: ignore[attr-defined]
        "rate_limit_buckets_deleted": int(buckets_result.rowcount or 0),  # type: ignore[attr-defined]
    }


def main() -> None:
    settings = get_settings()
    if not settings.database_url:
        raise SystemExit("DATABASE_URL must be set to clean up auth state.")

    engine = create_engine(settings.database_url)
    try:
        with Session(engine) as session:
            result = cleanup_auth_state(
                session,
                revoked_retention_days=settings.praxis_revoked_session_retention_days,
            )
            print(f"Auth cleanup complete: {result}")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
