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


IssueCategory = Literal[
    "typo", "incorrect_explanation", "broken_example", "missing_content", "other"
]
IssueStatus = Literal["open", "reviewed", "resolved", "dismissed"]


class BookmarkItem(BaseModel):
    topic_id: uuid.UUID
    topic_slug: str
    topic_title: str
    subject_slug: str
    subject_title: str
    semester_number: int = Field(ge=1, le=8)
    created_at: datetime


class BookmarkListResponse(BaseModel):
    items: list[BookmarkItem]
    total: int = Field(ge=0)


class TopicBookmarkStateResponse(BaseModel):
    topic_slug: str
    bookmarked: bool


class TopicNoteUpsertRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body_markdown: str = Field(max_length=10000)


class TopicNoteResponse(BaseModel):
    topic_slug: str
    body_markdown: str
    updated_at: datetime | None = None


class ContentIssueCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: IssueCategory
    description: str = Field(min_length=10, max_length=2000)


class ContentIssueResponse(BaseModel):
    id: uuid.UUID
    topic_slug: str
    category: IssueCategory
    status: IssueStatus
    created_at: datetime


class NoteDeleteResponse(BaseModel):
    topic_slug: str
    deleted: bool


class NoteSearchItem(BaseModel):
    topic_slug: str
    topic_title: str
    subject_slug: str
    subject_title: str
    semester_number: int = Field(ge=1, le=8)
    body_markdown: str
    updated_at: datetime


class NoteSearchResponse(BaseModel):
    items: list[NoteSearchItem]
    total: int = Field(ge=0)


class ReadingPositionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scroll_pct: int = Field(ge=0, le=100)


class ReadingPositionResponse(BaseModel):
    topic_slug: str
    scroll_pct: int = Field(ge=0, le=100)
    last_viewed_at: datetime


class SemesterCompletionItem(BaseModel):
    semester_number: int = Field(ge=1, le=8)
    total_topics: int = Field(ge=0)
    completed_topics: int = Field(ge=0)


class SubjectCompletionItem(BaseModel):
    subject_slug: str
    subject_code: str
    subject_title: str
    semester_number: int = Field(ge=1, le=8)
    total_topics: int = Field(ge=0)
    completed_topics: int = Field(ge=0)


class WeakTopicItem(BaseModel):
    topic_slug: str
    topic_title: str
    subject_title: str
    attempts: int = Field(ge=1)
    accuracy_pct: int = Field(ge=0, le=100)


class RecentLessonItem(BaseModel):
    topic_slug: str
    topic_title: str
    subject_slug: str
    subject_title: str
    status: ProgressStatus
    scroll_pct: int = Field(ge=0, le=100)
    last_viewed_at: datetime


class StudentAnalyticsResponse(BaseModel):
    total_topics: int = Field(ge=0)
    viewed_topics: int = Field(ge=0)
    completed_topics: int = Field(ge=0)
    total_attempts: int = Field(ge=0)
    correct_attempts: int = Field(ge=0)
    accuracy_pct: int | None = Field(default=None, ge=0, le=100)
    completed_assessments: int = Field(ge=0)
    unfinished_assessments: int = Field(ge=0)
    due_flashcards: int = Field(ge=0)
    total_reviews: int = Field(ge=0)
    semesters: list[SemesterCompletionItem]
    subjects: list[SubjectCompletionItem]
    weak_topics: list[WeakTopicItem]
    recent_lessons: list[RecentLessonItem]
