"""SQLAlchemy 2.x model for authenticated student topic completion and progress."""

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from praxis_api.db.base import Base
from praxis_api.modules.curriculum.models import TimestampMixin

_PROGRESS_STATUS_CHECK = "status IN ('not_started', 'in_progress', 'completed')"


class StudentTopicProgress(TimestampMixin, Base):
    __tablename__ = "student_topic_progress"
    __table_args__ = (
        UniqueConstraint("user_id", "topic_id", name="uq_student_progress_user_topic"),
        CheckConstraint(_PROGRESS_STATUS_CHECK, name="status_valid"),
        CheckConstraint(
            "(status = 'completed') = (completed_at IS NOT NULL)",
            name="completed_at_consistency",
        ),
        CheckConstraint("scroll_pct BETWEEN 0 AND 100", name="scroll_pct_range"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'in_progress'"))
    scroll_pct: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_viewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class StudentBookmark(TimestampMixin, Base):
    __tablename__ = "student_bookmarks"
    __table_args__ = (
        UniqueConstraint("user_id", "topic_id", name="uq_student_bookmarks_user_topic"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )


class StudentNote(TimestampMixin, Base):
    __tablename__ = "student_notes"
    __table_args__ = (
        UniqueConstraint("user_id", "topic_id", name="uq_student_notes_user_topic"),
        CheckConstraint("char_length(body_markdown) <= 10000", name="body_length_max"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    body_markdown: Mapped[str] = mapped_column(Text, nullable=False)


class ContentIssueReport(TimestampMixin, Base):
    __tablename__ = "content_issue_reports"
    __table_args__ = (
        CheckConstraint(
            "category IN ("
            "'typo', 'incorrect_explanation', 'broken_example', 'missing_content', 'other'"
            ")",
            name="category_valid",
        ),
        CheckConstraint(
            "char_length(description) BETWEEN 10 AND 2000",
            name="description_length_valid",
        ),
        CheckConstraint(
            "status IN ('open', 'reviewed', 'resolved', 'dismissed')",
            name="status_valid",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    category: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'open'"))
    reviewer_note: Mapped[str | None] = mapped_column(Text)
