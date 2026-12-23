"""SQLAlchemy 2.x model for authenticated student topic completion and progress."""

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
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
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'in_progress'"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_viewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
