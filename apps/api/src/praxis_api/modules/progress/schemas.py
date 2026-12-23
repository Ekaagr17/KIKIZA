"""Pydantic v2 contracts for authenticated student topic progress."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ProgressStatus = Literal["not_started", "in_progress", "completed"]


class TopicProgressUpdateRequest(BaseModel):
    """Progress update payload (user_id is strictly derived from session)."""

    model_config = ConfigDict(extra="forbid")

    status: ProgressStatus


class TopicProgressItem(BaseModel):
    topic_id: uuid.UUID
    topic_slug: str
    topic_title: str
    subject_slug: str
    subject_title: str
    semester_number: int = Field(ge=1, le=8)
    status: ProgressStatus
    completed_at: datetime | None = None
    last_viewed_at: datetime


class StudentProgressSummaryResponse(BaseModel):
    total_approved_topics: int = Field(ge=0)
    completed_topics: int = Field(ge=0)
    in_progress_topics: int = Field(ge=0)
    total_attempts: int = Field(ge=0)
    correct_attempts: int = Field(ge=0)
    items: list[TopicProgressItem]


class SingleTopicProgressResponse(BaseModel):
    topic_slug: str
    status: ProgressStatus
    completed_at: datetime | None = None
    last_viewed_at: datetime | None = None
    attempt_count: int = Field(ge=0)
    correct_count: int = Field(ge=0)
