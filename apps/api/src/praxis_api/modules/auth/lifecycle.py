"""Auth lifecycle models, token services, personal data export, and account deletion."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Text,
    delete,
    func,
    text,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from praxis_api.core.config import Settings
from praxis_api.db.base import Base
from praxis_api.modules.auth import repository
from praxis_api.modules.auth.models import User
from praxis_api.modules.auth.security import (
    PasswordService,
    generate_opaque_token,
    hash_sha256,
    normalize_email,
)

EMAIL_VERIFICATION_TTL_HOURS = 24
PASSWORD_RESET_TTL_HOURS = 1

NEUTRAL_PASSWORD_RESET_MESSAGE = (
    "If an account exists for that email, a reset instruction has been prepared."  # noqa: S105
)


class InvalidOrExpiredTokenError(ValueError):
    """Raised when a verification or password reset token is invalid, expired, or reused."""


class PasswordConfirmationError(ValueError):
    """Raised when account deletion password confirmation fails."""


class EmailVerificationToken(Base):
    """Single-use email verification token (stores SHA-256 hash only)."""

    __tablename__ = "email_verification_tokens"
    __table_args__ = (
        CheckConstraint("token_hash ~ '^[0-9a-f]{64}$'", name="token_hash_hex64"),
        CheckConstraint("expires_at > created_at", name="expires_after_created"),
        Index(
            "ix_email_verification_tokens_active_user",
            "user_id",
            postgresql_where=text("consumed_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def __repr__(self) -> str:
        return (
            f"EmailVerificationToken(id={self.id!r}, user_id={self.user_id!r}, "
            f"consumed={self.consumed_at is not None})"
        )


class PasswordResetToken(Base):
    """Single-use password reset token (stores SHA-256 hash only)."""

    __tablename__ = "password_reset_tokens"
    __table_args__ = (
        CheckConstraint("token_hash ~ '^[0-9a-f]{64}$'", name="token_hash_hex64"),
        CheckConstraint("expires_at > created_at", name="expires_after_created"),
        Index(
            "ix_password_reset_tokens_active_user",
            "user_id",
            postgresql_where=text("consumed_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def __repr__(self) -> str:
        return (
            f"PasswordResetToken(id={self.id!r}, user_id={self.user_id!r}, "
            f"consumed={self.consumed_at is not None})"
        )


def expose_dev_token(raw_token: str | None, settings: Settings) -> str | None:
    """Return raw token strictly in development/test; always None in production."""
    if raw_token is None:
        return None
    return raw_token if settings.praxis_env in ("development", "test") else None


def _row_to_jsonable(mapping: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in mapping.items():
        if isinstance(value, uuid.UUID):
            out[key] = str(value)
        elif isinstance(value, date):
            out[key] = value.isoformat()
        else:
            out[key] = value
    return out


async def issue_email_verification_token(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    now: datetime | None = None,
) -> str:
    """Invalidate prior unconsumed verification tokens and store a fresh 24h SHA-256 hash."""
    ts = now or datetime.now(UTC)
    await session.execute(
        update(EmailVerificationToken)
        .where(
            EmailVerificationToken.user_id == user_id,
            EmailVerificationToken.consumed_at.is_(None),
        )
        .values(consumed_at=ts)
    )
    raw_token = generate_opaque_token()
    row = EmailVerificationToken(
        user_id=user_id,
        token_hash=hash_sha256(raw_token),
        created_at=ts,
        expires_at=ts + timedelta(hours=EMAIL_VERIFICATION_TTL_HOURS),
        consumed_at=None,
    )
    session.add(row)
    await session.commit()
    return raw_token


async def consume_email_verification_token(
    session: AsyncSession,
    *,
    raw_token: str,
    now: datetime | None = None,
) -> uuid.UUID:
    """Atomically consume a valid verification token and stamp users.email_verified_at."""
    ts = now or datetime.now(UTC)
    token_hash = hash_sha256(raw_token)

    result = await session.execute(
        text(
            """
            UPDATE email_verification_tokens
            SET consumed_at = :ts
            WHERE token_hash = :token_hash
              AND consumed_at IS NULL
              AND expires_at > :ts
            RETURNING user_id
            """
        ),
        {"ts": ts, "token_hash": token_hash},
    )
    row = result.first()
    if row is None:
        await session.rollback()
        raise InvalidOrExpiredTokenError("Verification token is invalid or expired")

    user_id: uuid.UUID = row[0]
    user_update = await session.execute(
        text(
            """
            UPDATE users
            SET email_verified_at = :ts,
                updated_at = :ts
            WHERE id = :user_id
              AND is_active = true
            RETURNING id
            """
        ),
        {"ts": ts, "user_id": user_id},
    )
    if user_update.first() is None:
        await session.rollback()
        raise InvalidOrExpiredTokenError("Verification token is invalid or expired")

    await session.commit()
    return user_id


async def issue_password_reset_token(
    session: AsyncSession,
    *,
    email: str,
    now: datetime | None = None,
) -> str | None:
    """Create a 1h password reset token if an active account matches email.

    Always returns None quietly when no active account exists so callers can
    preserve anti-enumeration semantics.
    """
    normalized = normalize_email(email)
    user = await repository.get_user_by_email(session, normalized)
    if user is None or not user.is_active:
        return None

    ts = now or datetime.now(UTC)
    await session.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.consumed_at.is_(None),
        )
        .values(consumed_at=ts)
    )
    raw_token = generate_opaque_token()
    row = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_sha256(raw_token),
        created_at=ts,
        expires_at=ts + timedelta(hours=PASSWORD_RESET_TTL_HOURS),
        consumed_at=None,
    )
    session.add(row)
    await session.commit()
    return raw_token


async def consume_password_reset_token(
    session: AsyncSession,
    *,
    raw_token: str,
    new_password: str,
    password_service: PasswordService,
    now: datetime | None = None,
) -> uuid.UUID:
    """Atomically consume a reset token, update Argon2id hash, and revoke all sessions."""
    ts = now or datetime.now(UTC)
    token_hash = hash_sha256(raw_token)

    result = await session.execute(
        text(
            """
            UPDATE password_reset_tokens
            SET consumed_at = :ts
            WHERE token_hash = :token_hash
              AND consumed_at IS NULL
              AND expires_at > :ts
            RETURNING user_id
            """
        ),
        {"ts": ts, "token_hash": token_hash},
    )
    row = result.first()
    if row is None:
        await session.rollback()
        raise InvalidOrExpiredTokenError("Password reset token is invalid or expired")

    user_id: uuid.UUID = row[0]
    active_user = (
        await session.execute(
            text("SELECT id FROM users WHERE id = :user_id AND is_active = true"),
            {"user_id": user_id},
        )
    ).first()
    if active_user is None:
        await session.rollback()
        raise InvalidOrExpiredTokenError("Password reset token is invalid or expired")

    try:
        pw_hash = await password_service.hash_password(new_password)
    except Exception:
        await session.rollback()
        raise

    await session.execute(
        text(
            """
            UPDATE users
            SET password_hash = :pw_hash,
                updated_at = :ts
            WHERE id = :user_id
            """
        ),
        {"pw_hash": pw_hash, "ts": ts, "user_id": user_id},
    )
    # Invalidate any other outstanding reset tokens for this user.
    await session.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user_id,
            PasswordResetToken.consumed_at.is_(None),
        )
        .values(consumed_at=ts)
    )
    # Revoke every active session so compromised cookies cannot survive a reset.
    await repository.revoke_all_user_sessions(session, user_id, now=ts)
    await session.commit()
    return user_id


async def export_user_personal_data(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Export only the authenticated user's own records (no hashes, tokens, or peer data)."""
    ts = now or datetime.now(UTC)

    profile_row = (
        (
            await session.execute(
                text(
                    """
                SELECT id, email, display_name, role, is_active,
                       email_verified_at, created_at, updated_at
                FROM users
                WHERE id = :user_id
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .one()
    )

    topic_progress_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, topic_id, status, completed_at, last_viewed_at,
                       created_at, updated_at
                FROM student_topic_progress
                WHERE user_id = :user_id
                ORDER BY created_at ASC
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .all()
    )

    question_attempt_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, question_id, selected_option_index, is_correct, submitted_at
                FROM question_attempts
                WHERE user_id = :user_id
                ORDER BY submitted_at ASC
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .all()
    )

    assessment_session_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, assessment_id, status, started_at, expires_at,
                       submitted_at, earned_points, total_points, score_pct, passed
                FROM assessment_sessions
                WHERE user_id = :user_id
                ORDER BY started_at ASC
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .all()
    )

    gamification_row = (
        (
            await session.execute(
                text(
                    """
                SELECT total_xp, level, current_streak, longest_streak,
                       last_activity_date, leaderboard_opt_in, updated_at
                FROM user_gamification_state
                WHERE user_id = :user_id
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .first()
    )

    xp_event_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, source_type, source_ref_id, idempotency_key, xp_delta, created_at
                FROM xp_events
                WHERE user_id = :user_id
                ORDER BY created_at ASC
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .all()
    )

    revision_card_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, topic_id, front_text, back_text, difficulty,
                       origin_kind, status, created_at, updated_at
                FROM revision_cards
                WHERE owner_user_id = :user_id
                ORDER BY created_at ASC
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .all()
    )

    revision_review_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, card_id, quality, previous_interval_days,
                       new_interval_days, reviewed_at
                FROM revision_reviews
                WHERE user_id = :user_id
                ORDER BY reviewed_at ASC
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .all()
    )

    code_submission_rows = (
        (
            await session.execute(
                text(
                    """
                SELECT id, exercise_id, execution_job_id, passed_count, total_count,
                       all_passed, test_results_json, submitted_at
                FROM code_submissions
                WHERE user_id = :user_id
                ORDER BY submitted_at ASC
                """
                ),
                {"user_id": user_id},
            )
        )
        .mappings()
        .all()
    )

    return {
        "exported_at": ts.isoformat(),
        "profile": _row_to_jsonable(dict(profile_row)),
        "topic_progress": [_row_to_jsonable(dict(r)) for r in topic_progress_rows],
        "question_attempts": [_row_to_jsonable(dict(r)) for r in question_attempt_rows],
        "assessment_sessions": [_row_to_jsonable(dict(r)) for r in assessment_session_rows],
        "gamification_state": (
            _row_to_jsonable(dict(gamification_row)) if gamification_row is not None else None
        ),
        "xp_events": [_row_to_jsonable(dict(r)) for r in xp_event_rows],
        "revision_cards_owned": [_row_to_jsonable(dict(r)) for r in revision_card_rows],
        "revision_reviews": [_row_to_jsonable(dict(r)) for r in revision_review_rows],
        "code_submissions": [_row_to_jsonable(dict(r)) for r in code_submission_rows],
    }


async def delete_user_account(
    session: AsyncSession,
    *,
    user: User,
    confirm_password: str,
    password_service: PasswordService,
) -> None:
    """Verify password with Argon2id (fail closed) and cascade-delete the user row."""
    valid = await password_service.verify_password(user.password_hash, confirm_password)
    if not valid:
        raise PasswordConfirmationError("Password confirmation failed")

    await session.execute(delete(User).where(User.id == user.id))
    await session.commit()
