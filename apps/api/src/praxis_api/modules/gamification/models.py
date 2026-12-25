"""SQLAlchemy 2.x models for gamification XP ledger, state, achievements, and challenges.

Uses PostgreSQL 18 native ``uuidv7()`` primary keys, ``TEXT + CHECK`` enums, and
explicit constraint names matching ``praxis_api.db.base.NAMING_CONVENTION``.
"""

import uuid
from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from praxis_api.db.base import Base
from praxis_api.modules.curriculum.models import TimestampMixin

_XP_SOURCE_TYPE_CHECK = (
    "source_type IN ("
    "'topic_complete', 'practice_correct', 'assessment_complete', "
    "'coding_pass', 'revision_review', 'challenge_complete'"
    ")"
)
_ACHIEVEMENT_CRITERIA_CHECK = (
    "criteria_kind IN ("
    "'xp_total', 'streak_days', 'topics_completed', "
    "'practice_correct', 'challenges_completed'"
    ")"
)
_CHALLENGE_KIND_CHECK = "challenge_kind IN ('daily', 'weekly')"
_CHALLENGE_METRIC_CHECK = (
    "metric_kind IN ('practice_correct', 'topics_completed', 'revision_reviews', 'coding_passes')"
)


class XpEvent(Base):
    """Append-only XP award ledger with server-side idempotency."""

    __tablename__ = "xp_events"
    __table_args__ = (
        CheckConstraint(_XP_SOURCE_TYPE_CHECK, name="source_type_valid"),
        CheckConstraint("xp_delta BETWEEN 1 AND 500", name="xp_delta_range"),
        CheckConstraint(
            "char_length(btrim(source_ref_id)) BETWEEN 1 AND 256",
            name="source_ref_id_valid",
        ),
        CheckConstraint(
            "char_length(btrim(idempotency_key)) BETWEEN 1 AND 256",
            name="idempotency_key_valid",
        ),
        Index("ix_xp_events_user_created", "user_id", text("created_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    source_type: Mapped[str] = mapped_column(Text, nullable=False)
    source_ref_id: Mapped[str] = mapped_column(Text, nullable=False)
    idempotency_key: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    xp_delta: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def __repr__(self) -> str:
        return (
            f"XpEvent(id={self.id!r}, source_type={self.source_type!r}, xp_delta={self.xp_delta!r})"
        )


class UserGamificationState(Base):
    """Materialized per-user XP, level, streak, and leaderboard privacy preference."""

    __tablename__ = "user_gamification_state"
    __table_args__ = (
        CheckConstraint("total_xp >= 0", name="total_xp_nonneg"),
        CheckConstraint("level >= 1", name="level_pos"),
        CheckConstraint("current_streak >= 0", name="current_streak_nonneg"),
        CheckConstraint("longest_streak >= 0", name="longest_streak_nonneg"),
        CheckConstraint("longest_streak >= current_streak", name="longest_ge_current"),
        Index(
            "ix_user_gamification_state_leaderboard",
            text("total_xp DESC"),
            text("current_streak DESC"),
            postgresql_where=text("leaderboard_opt_in = true"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    total_xp: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    level: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    current_streak: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    longest_streak: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    last_activity_date: Mapped[date | None] = mapped_column(Date)
    leaderboard_opt_in: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    def __repr__(self) -> str:
        return (
            f"UserGamificationState(level={self.level!r}, total_xp={self.total_xp!r}, "
            f"leaderboard_opt_in={self.leaderboard_opt_in!r})"
        )


class Achievement(TimestampMixin, Base):
    """Catalog of server-defined achievements."""

    __tablename__ = "achievements"
    __table_args__ = (
        CheckConstraint(_ACHIEVEMENT_CRITERIA_CHECK, name="criteria_kind_valid"),
        CheckConstraint("threshold > 0", name="threshold_pos"),
        CheckConstraint("xp_reward BETWEEN 0 AND 500", name="xp_reward_range"),
        CheckConstraint("char_length(btrim(code)) BETWEEN 1 AND 100", name="code_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    code: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    criteria_kind: Mapped[str] = mapped_column(Text, nullable=False)
    threshold: Mapped[int] = mapped_column(Integer, nullable=False)
    xp_reward: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class UserAchievement(Base):
    """Record of achievements unlocked by a user."""

    __tablename__ = "user_achievements"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "achievement_id",
            name="uq_user_achievements_user_achievement",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    achievement_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("achievements.id", ondelete="CASCADE"), nullable=False, index=True
    )
    unlocked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Challenge(TimestampMixin, Base):
    """Catalog of recurring daily and weekly learning challenges."""

    __tablename__ = "challenges"
    __table_args__ = (
        CheckConstraint(_CHALLENGE_KIND_CHECK, name="challenge_kind_valid"),
        CheckConstraint(_CHALLENGE_METRIC_CHECK, name="metric_kind_valid"),
        CheckConstraint("target_count > 0", name="target_count_pos"),
        CheckConstraint("xp_reward BETWEEN 1 AND 500", name="xp_reward_range"),
        CheckConstraint("char_length(btrim(code)) BETWEEN 1 AND 100", name="code_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    code: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    challenge_kind: Mapped[str] = mapped_column(Text, nullable=False)
    metric_kind: Mapped[str] = mapped_column(Text, nullable=False)
    target_count: Mapped[int] = mapped_column(Integer, nullable=False)
    xp_reward: Mapped[int] = mapped_column(Integer, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class UserChallengeProgress(Base):
    """Per-user progress for a challenge within a specific UTC day or ISO week."""

    __tablename__ = "user_challenge_progress"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "challenge_id",
            "period_key",
            name="uq_user_challenge_progress_user_challenge_period",
        ),
        CheckConstraint("progress_count >= 0", name="progress_count_nonneg"),
        CheckConstraint("char_length(btrim(period_key)) BETWEEN 1 AND 32", name="period_key_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    challenge_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("challenges.id", ondelete="CASCADE"), nullable=False, index=True
    )
    period_key: Mapped[str] = mapped_column(Text, nullable=False)
    progress_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
