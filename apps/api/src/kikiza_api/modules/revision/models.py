"""SQLAlchemy 2.x models for SM-2 spaced revision cards, state, and append-only reviews.

Uses PostgreSQL 18 native ``uuidv7()`` primary keys, ``TEXT + CHECK`` enums, and
explicit constraint names matching ``kikiza_api.db.base.NAMING_CONVENTION``.
"""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from kikiza_api.db.base import Base
from kikiza_api.modules.curriculum.models import TimestampMixin

_DIFFICULTY_CHECK = "difficulty IN ('introductory', 'foundational', 'intermediate', 'advanced')"
_ORIGIN_KIND_CHECK = "origin_kind IN ('authored', 'demo', 'student')"
_CARD_STATUS_CHECK = "status IN ('draft', 'published')"


class RevisionCard(TimestampMixin, Base):
    """Flashcard for spaced repetition (shared curriculum card or private student card)."""

    __tablename__ = "revision_cards"
    __table_args__ = (
        CheckConstraint(_DIFFICULTY_CHECK, name="difficulty_valid"),
        CheckConstraint(_ORIGIN_KIND_CHECK, name="origin_kind_valid"),
        CheckConstraint(_CARD_STATUS_CHECK, name="status_valid"),
        CheckConstraint("char_length(btrim(front_text)) > 0", name="front_text_nonempty"),
        CheckConstraint("char_length(btrim(back_text)) > 0", name="back_text_nonempty"),
        CheckConstraint(
            "origin_kind <> 'student' OR owner_user_id IS NOT NULL",
            name="student_card_has_owner",
        ),
        Index(
            "ix_revision_cards_shared_published",
            "topic_id",
            postgresql_where=text("owner_user_id IS NULL AND status = 'published'"),
        ),
        Index("ix_revision_cards_owner_topic", "owner_user_id", "topic_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    front_text: Mapped[str] = mapped_column(Text, nullable=False)
    back_text: Mapped[str] = mapped_column(Text, nullable=False)
    difficulty: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'foundational'")
    )
    origin_kind: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))


class RevisionCardState(TimestampMixin, Base):
    """Per-user SM-2 scheduling state for a single revision card."""

    __tablename__ = "revision_card_states"
    __table_args__ = (
        UniqueConstraint("user_id", "card_id", name="uq_revision_card_states_user_card"),
        CheckConstraint("repetitions >= 0", name="repetitions_nonneg"),
        CheckConstraint("interval_days >= 1", name="interval_days_pos"),
        CheckConstraint("ease_factor >= 1.30", name="ease_factor_floor"),
        Index("ix_revision_card_states_user_due", "user_id", "due_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    card_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("revision_cards.id", ondelete="CASCADE"), nullable=False, index=True
    )
    repetitions: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    interval_days: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    ease_factor: Mapped[Decimal] = mapped_column(
        Numeric(4, 2), nullable=False, server_default=text("2.50")
    )
    due_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RevisionReview(Base):
    """Append-only review audit log (migration 0005 should attach a BEFORE UPDATE trigger)."""

    __tablename__ = "revision_reviews"
    __table_args__ = (
        CheckConstraint("quality BETWEEN 0 AND 5", name="quality_range"),
        CheckConstraint("previous_interval_days >= 0", name="previous_interval_nonneg"),
        CheckConstraint("new_interval_days >= 1", name="new_interval_pos"),
        Index("ix_revision_reviews_user_reviewed", "user_id", text("reviewed_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    card_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("revision_cards.id", ondelete="CASCADE"), nullable=False, index=True
    )
    quality: Mapped[int] = mapped_column(Integer, nullable=False)
    previous_interval_days: Mapped[int] = mapped_column(Integer, nullable=False)
    new_interval_days: Mapped[int] = mapped_column(Integer, nullable=False)
    reviewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
