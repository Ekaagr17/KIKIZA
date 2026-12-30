"""PostgreSQL repository layer for users, opaque sessions, and rate-limit buckets."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.modules.auth.models import User, UserSession
from kikiza_api.modules.auth.security import hash_sha256


async def get_user_by_email(session: AsyncSession, email: str) -> User | None:
    stmt = select(User).where(User.email == email).limit(1)
    return (await session.execute(stmt)).scalar_one_or_none()


async def create_student_user(
    session: AsyncSession,
    *,
    email: str,
    display_name: str,
    password_hash: str,
) -> User:
    """Create a user with role hardcoded to 'student' (never caller-supplied)."""
    user = User(
        email=email,
        display_name=display_name,
        password_hash=password_hash,
        role="student",
        is_active=True,
    )
    session.add(user)
    await session.flush()
    return user


async def create_session_row(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    token_hash: str,
    csrf_token: str,
    ttl_hours: int,
    now: datetime | None = None,
) -> UserSession:
    ts = now or datetime.now(UTC)
    row = UserSession(
        user_id=user_id,
        token_hash=token_hash,
        csrf_token=csrf_token,
        created_at=ts,
        last_seen_at=ts,
        expires_at=ts + timedelta(hours=ttl_hours),
        revoked_at=None,
    )
    session.add(row)
    await session.flush()
    return row


async def get_active_session_with_user(
    session: AsyncSession,
    *,
    token_hash: str,
    idle_hours: int,
    now: datetime | None = None,
) -> tuple[UserSession, User] | None:
    ts = now or datetime.now(UTC)
    idle_cutoff = ts - timedelta(hours=idle_hours)
    stmt = (
        select(UserSession, User)
        .join(User, User.id == UserSession.user_id)
        .where(
            UserSession.token_hash == token_hash,
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > ts,
            UserSession.last_seen_at > idle_cutoff,
            User.is_active.is_(True),
        )
        .limit(1)
    )
    row = (await session.execute(stmt)).first()
    return (row[0], row[1]) if row is not None else None


async def touch_session(
    session: AsyncSession,
    session_id: uuid.UUID,
    *,
    now: datetime | None = None,
) -> None:
    ts = now or datetime.now(UTC)
    await session.execute(
        update(UserSession).where(UserSession.id == session_id).values(last_seen_at=ts)
    )


async def revoke_session_by_id(
    session: AsyncSession,
    session_id: uuid.UUID,
    *,
    now: datetime | None = None,
) -> None:
    ts = now or datetime.now(UTC)
    await session.execute(
        update(UserSession)
        .where(UserSession.id == session_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=ts)
    )


async def revoke_session_by_hash(
    session: AsyncSession,
    token_hash: str,
    *,
    now: datetime | None = None,
) -> None:
    ts = now or datetime.now(UTC)
    await session.execute(
        update(UserSession)
        .where(UserSession.token_hash == token_hash, UserSession.revoked_at.is_(None))
        .values(revoked_at=ts)
    )


async def revoke_all_user_sessions(
    session: AsyncSession,
    user_id: uuid.UUID,
    *,
    exclude_session_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> None:
    ts = now or datetime.now(UTC)
    stmt = update(UserSession).where(
        UserSession.user_id == user_id,
        UserSession.revoked_at.is_(None),
    )
    if exclude_session_id is not None:
        stmt = stmt.where(UserSession.id != exclude_session_id)
    await session.execute(stmt.values(revoked_at=ts))


async def check_and_increment_rate_limit(
    session: AsyncSession,
    *,
    scope: str,
    identifier: str,
    max_attempts: int,
    window_seconds: int,
    now: datetime | None = None,
) -> tuple[bool, int]:
    """Atomically increment a hashed rate-limit bucket in PostgreSQL.

    Returns ``(allowed, retry_after_seconds)``.
    """
    ts = now or datetime.now(UTC)
    bucket_key = hash_sha256(f"{scope}:{identifier}")
    window_cutoff = ts - timedelta(seconds=window_seconds)

    upsert_sql = text(
        """
        INSERT INTO auth_rate_limit_buckets (
            bucket_key, window_started_at, attempt_count, locked_until
        )
        VALUES (:bucket_key, :ts, 1, NULL)
        ON CONFLICT (bucket_key) DO UPDATE SET
            window_started_at = CASE
                WHEN auth_rate_limit_buckets.window_started_at <= :window_cutoff
                    THEN :ts
                ELSE auth_rate_limit_buckets.window_started_at
            END,
            attempt_count = CASE
                WHEN auth_rate_limit_buckets.window_started_at <= :window_cutoff
                    THEN 1
                ELSE auth_rate_limit_buckets.attempt_count + 1
            END,
            locked_until = CASE
                WHEN auth_rate_limit_buckets.window_started_at <= :window_cutoff
                    THEN NULL
                WHEN auth_rate_limit_buckets.attempt_count + 1 > :max_attempts
                    THEN auth_rate_limit_buckets.window_started_at
                        + make_interval(secs => :window_seconds)
                ELSE auth_rate_limit_buckets.locked_until
            END
        RETURNING attempt_count, window_started_at, locked_until
        """
    )
    row = (
        await session.execute(
            upsert_sql,
            {
                "bucket_key": bucket_key,
                "ts": ts,
                "window_cutoff": window_cutoff,
                "max_attempts": max_attempts,
                "window_seconds": window_seconds,
            },
        )
    ).one()
    attempt_count = int(row[0])
    window_started_at: datetime = row[1]

    if attempt_count > max_attempts:
        reset_at = window_started_at + timedelta(seconds=window_seconds)
        retry_after = max(1, int((reset_at - ts).total_seconds()))
        return False, retry_after
    return True, 0
