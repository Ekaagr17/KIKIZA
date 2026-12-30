"""SQLAlchemy 2.x models for assessments, questions, timed sessions, and responses.

Uses PostgreSQL 18 native ``uuidv7()`` primary keys, ``TEXT + CHECK`` enums, and
explicit constraint names to match ``kikiza_api.db.base.NAMING_CONVENTION``.
"""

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
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from kikiza_api.db.base import Base
from kikiza_api.modules.curriculum.models import TimestampMixin

_ASSESSMENT_KIND_CHECK = "assessment_kind IN ('topic_quiz', 'unit_test', 'mock_exam')"
_ASSESSMENT_STATUS_CHECK = "status IN ('draft', 'published')"
_SESSION_STATUS_CHECK = "status IN ('in_progress', 'submitted', 'expired')"


class Assessment(TimestampMixin, Base):
    """Published or draft assessment definition linked optionally to a subject or topic."""

    __tablename__ = "assessments"
    __table_args__ = (
        UniqueConstraint("slug", name="uq_assessments_slug"),
        CheckConstraint(_ASSESSMENT_KIND_CHECK, name="assessment_kind_valid"),
        CheckConstraint("time_limit_minutes BETWEEN 5 AND 180", name="time_limit_range"),
        CheckConstraint("passing_score_pct BETWEEN 0 AND 100", name="passing_score_range"),
        CheckConstraint(_ASSESSMENT_STATUS_CHECK, name="status_valid"),
        Index(
            "ix_assessments_published",
            "assessment_kind",
            "slug",
            postgresql_where=text("status = 'published'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    subject_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), nullable=True, index=True
    )
    topic_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=True, index=True
    )
    slug: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    assessment_kind: Mapped[str] = mapped_column(Text, nullable=False)
    time_limit_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    passing_score_pct: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))

    def __repr__(self) -> str:
        return f"Assessment(id={self.id!r}, slug={self.slug!r}, status={self.status!r})"


class AssessmentQuestion(Base):
    """Ordered mapping of practice questions into an assessment with point values."""

    __tablename__ = "assessment_questions"
    __table_args__ = (
        UniqueConstraint(
            "assessment_id",
            "question_id",
            name="uq_assessment_questions_assessment_question",
        ),
        UniqueConstraint(
            "assessment_id",
            "sequence_order",
            name="uq_assessment_questions_assessment_order",
        ),
        CheckConstraint("sequence_order >= 0", name="sequence_order_nonneg"),
        CheckConstraint("points BETWEEN 1 AND 20", name="points_range"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    assessment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assessments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("practice_questions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    points: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))


class AssessmentSession(Base):
    """Student-owned timed attempt session with server-computed score and pass status."""

    __tablename__ = "assessment_sessions"
    __table_args__ = (
        CheckConstraint(_SESSION_STATUS_CHECK, name="status_valid"),
        CheckConstraint("expires_at > started_at", name="expires_after_started"),
        CheckConstraint("earned_points >= 0", name="earned_points_nonneg"),
        CheckConstraint("total_points >= 0", name="total_points_nonneg"),
        CheckConstraint("score_pct BETWEEN 0 AND 100", name="score_pct_range"),
        CheckConstraint("earned_points <= total_points", name="earned_lte_total"),
        CheckConstraint(
            "(status = 'in_progress') = (submitted_at IS NULL)",
            name="submitted_at_consistency",
        ),
        Index("ix_assessment_sessions_user_started", "user_id", text("started_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    assessment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assessments.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'in_progress'"))
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    earned_points: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    total_points: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    score_pct: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    passed: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))

    def __repr__(self) -> str:
        return (
            f"AssessmentSession(id={self.id!r}, user_id={self.user_id!r}, status={self.status!r})"
        )


class AssessmentResponse(Base):
    """Per-question student response recorded atomically during session submission."""

    __tablename__ = "assessment_responses"
    __table_args__ = (
        UniqueConstraint(
            "session_id",
            "question_id",
            name="uq_assessment_responses_session_question",
        ),
        CheckConstraint("selected_option_index >= 0", name="selected_option_nonneg"),
        CheckConstraint("points_earned >= 0", name="points_earned_nonneg"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assessment_sessions.id", ondelete="CASCADE"), nullable=False
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("practice_questions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    selected_option_index: Mapped[int] = mapped_column(Integer, nullable=False)
    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False)
    points_earned: Mapped[int] = mapped_column(Integer, nullable=False)
    answered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
