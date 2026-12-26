"""SQLAlchemy 2.x model for the admin-only persisted Academic Review Queue."""

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from praxis_api.db.base import Base
from praxis_api.modules.curriculum.models import TimestampMixin

_REVIEW_STATUS_CHECK = "review_status IN ('needs_review', 'approved', 'rejected')"


class AcademicReviewItem(TimestampMixin, Base):
    """Admin-only item awaiting faculty/SME review (zero auto-approvals)."""

    __tablename__ = "academic_review_items"
    __table_args__ = (
        UniqueConstraint("item_code", name="uq_academic_review_items_code"),
        CheckConstraint(_REVIEW_STATUS_CHECK, name="review_status_valid"),
        Index("ix_academic_review_items_status_subject", "review_status", "subject_code"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    item_code: Mapped[str] = mapped_column(Text, nullable=False)
    subject_code: Mapped[str] = mapped_column(Text, nullable=False)
    unit_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    topic_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("topics.id", ondelete="SET NULL"), nullable=True
    )
    current_interpretation: Mapped[str] = mapped_column(Text, nullable=False)
    reason_for_uncertainty: Mapped[str] = mapped_column(Text, nullable=False)
    proposed_resolution: Mapped[str] = mapped_column(Text, nullable=False)
    review_status: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'needs_review'")
    )
    reviewer_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewer_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
