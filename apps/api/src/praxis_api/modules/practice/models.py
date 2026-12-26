"""SQLAlchemy 2.x models for graded practice questions and append-only attempt logs."""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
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
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from praxis_api.db.base import Base
from praxis_api.modules.curriculum.models import TimestampMixin

_QUESTION_TYPE_CHECK = (
    "question_type IN ("
    "'mcq', 'predict_output', 'debug_python', 'coding_python', "
    "'numerical', 'conceptual', 'true_false', 'application', "
    "'multi_select', 'code_output', 'debugging'"
    ")"
)
_DIFFICULTY_CHECK = "difficulty IN ('introductory', 'foundational', 'intermediate', 'advanced')"
_ORIGIN_CHECK = "origin_kind IN ('authored', 'demo', 'ai_draft')"
_STATUS_CHECK = "status IN ('draft', 'reviewed', 'published')"


class PracticeQuestion(TimestampMixin, Base):
    """Single source of truth for MCQs (answer keys never leave GET endpoints)."""

    __tablename__ = "practice_questions"
    __table_args__ = (
        UniqueConstraint("topic_id", "code", name="uq_practice_questions_topic_code"),
        UniqueConstraint("topic_id", "sequence_order", name="uq_practice_questions_topic_order"),
        CheckConstraint(_QUESTION_TYPE_CHECK, name="question_type_valid"),
        CheckConstraint(_DIFFICULTY_CHECK, name="difficulty_valid"),
        CheckConstraint(_ORIGIN_CHECK, name="origin_kind_valid"),
        CheckConstraint(_STATUS_CHECK, name="status_valid"),
        CheckConstraint("sequence_order >= 0", name="sequence_order_nonneg"),
        CheckConstraint("marks >= 1", name="marks_pos"),
        CheckConstraint(
            "jsonb_typeof(options_json) = 'array' AND jsonb_array_length(options_json) >= 2",
            name="options_array_min2",
        ),
        CheckConstraint(
            "correct_option_index >= 0 AND correct_option_index < jsonb_array_length(options_json)",
            name="correct_option_in_bounds",
        ),
        Index(
            "ix_practice_questions_student_visible",
            "topic_id",
            "sequence_order",
            postgresql_where=text("status = 'published' AND origin_kind <> 'ai_draft'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code: Mapped[str] = mapped_column(Text, nullable=False)
    question_type: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'mcq'"))
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    options_json: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    correct_option_index: Mapped[int] = mapped_column(Integer, nullable=False)
    correct_indices_json: Mapped[list[int] | None] = mapped_column(JSONB, nullable=True)
    tolerance: Mapped[Decimal | None] = mapped_column(Numeric(12, 6), nullable=True)
    marks: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    difficulty: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'foundational'")
    )
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    origin_kind: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))

    def __repr__(self) -> str:
        return f"PracticeQuestion(id={self.id!r}, code={self.code!r}, status={self.status!r})"


class QuestionAttempt(Base):
    """Append-only student practice attempt (protected by DB BEFORE UPDATE trigger)."""

    __tablename__ = "question_attempts"
    __table_args__ = (
        CheckConstraint("selected_option_index >= 0", name="selected_option_nonneg"),
        Index("ix_question_attempts_user_submitted", "user_id", text("submitted_at DESC")),
        Index(
            "ix_question_attempts_user_question_submitted",
            "user_id",
            "question_id",
            text("submitted_at DESC"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("practice_questions.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    selected_option_index: Mapped[int] = mapped_column(Integer, nullable=False)
    selected_indices_json: Mapped[list[int] | None] = mapped_column(JSONB, nullable=True)
    submitted_numerical: Mapped[Decimal | None] = mapped_column(Numeric(18, 6), nullable=True)
    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
