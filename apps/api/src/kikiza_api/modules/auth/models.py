"""SQLAlchemy 2.x models for student accounts, opaque sessions, and auth throttling."""

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from kikiza_api.db.base import Base
from kikiza_api.modules.curriculum.models import TimestampMixin

_USER_ROLE_CHECK = "role IN ('student', 'admin')"


class User(TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "email = lower(btrim(email)) AND position('@' in email) > 1",
            name="email_normalized",
        ),
        CheckConstraint(
            "char_length(btrim(display_name)) BETWEEN 1 AND 80",
            name="display_name_length",
        ),
        CheckConstraint(_USER_ROLE_CHECK, name="role_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    email: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(Text, nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    role: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'student'"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))

    sessions: Mapped[list[UserSession]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:
        return f"User(id={self.id!r}, role={self.role!r}, is_active={self.is_active!r})"


class UserSession(Base):
    """Server-side opaque session (stores SHA-256 hash of raw cookie token only)."""

    __tablename__ = "user_sessions"
    __table_args__ = (
        CheckConstraint("token_hash ~ '^[0-9a-f]{64}$'", name="token_hash_hex64"),
        CheckConstraint("char_length(csrf_token) >= 32", name="csrf_token_length"),
        CheckConstraint("expires_at > created_at", name="expires_after_created"),
        Index(
            "ix_user_sessions_active_user",
            "user_id",
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    token_hash: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    csrf_token: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship(back_populates="sessions")

    def __repr__(self) -> str:
        return (
            f"UserSession(id={self.id!r}, user_id={self.user_id!r}, "
            f"revoked={self.revoked_at is not None})"
        )


class AuthRateLimitBucket(Base):
    """PostgreSQL-backed rate-limit bucket (keyed by SHA-256 hash — no raw IP/email)."""

    __tablename__ = "auth_rate_limit_buckets"
    __table_args__ = (
        CheckConstraint("bucket_key ~ '^[0-9a-f]{64}$'", name="bucket_key_hex64"),
        CheckConstraint("attempt_count >= 0", name="attempt_count_nonneg"),
    )

    bucket_key: Mapped[str] = mapped_column(Text, primary_key=True)
    window_started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    attempt_count: Mapped[int] = mapped_column(Integer, nullable=False)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
