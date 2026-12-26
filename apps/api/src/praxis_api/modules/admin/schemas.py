"""Pydantic v2 response schemas for admin-only operational oversight routes."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

TopicReviewStatus = Literal["draft", "needs_review", "verified", "approved", "superseded"]


class AdminOverviewResponse(BaseModel):
    total_users: int
    active_users: int
    total_subjects: int
    total_topics: int
    published_topics: int
    pending_review_topics: int
    total_execution_jobs: int
    active_workers: int
    execution_enabled: bool


class AdminCurriculumReviewItem(BaseModel):
    id: uuid.UUID
    entity_type: str
    entity_id: uuid.UUID
    from_status: str | None
    to_status: str
    reviewer_label: str
    note: str | None
    created_at: datetime


class AdminCurriculumReviewListResponse(BaseModel):
    items: list[AdminCurriculumReviewItem]
    total: int


class AdminWorkerStatusItem(BaseModel):
    worker_id: str
    runtime_kind: str
    last_seen_at: datetime
    is_fresh: bool


class AdminWorkerStatusResponse(BaseModel):
    execution_enabled: bool
    hardened_runtime_confirmed: bool
    workers: list[AdminWorkerStatusItem]
    queued_jobs: int
    running_jobs: int


class AdminUserItem(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    role: str
    is_active: bool
    created_at: datetime


class AdminUserListResponse(BaseModel):
    items: list[AdminUserItem]
    total: int


class AdminUpdateUserStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_active: bool


class AdminCurriculumTopicItem(BaseModel):
    id: uuid.UUID
    slug: str
    title: str
    subject_slug: str
    subject_title: str
    semester_number: int
    status: str
    is_demo: bool
    updated_at: datetime


class AdminCurriculumTopicListResponse(BaseModel):
    items: list[AdminCurriculumTopicItem]
    total: int


class AdminUpdateTopicStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    to_status: TopicReviewStatus
    note: str | None = Field(default=None, max_length=500)


IssueReportStatus = Literal["open", "reviewed", "resolved", "dismissed"]


class AdminIssueReportItem(BaseModel):
    id: uuid.UUID
    topic_id: uuid.UUID
    topic_slug: str
    topic_title: str
    reporter_display_name: str
    category: str
    description: str
    status: IssueReportStatus
    reviewer_note: str | None
    created_at: datetime


class AdminIssueReportListResponse(BaseModel):
    items: list[AdminIssueReportItem]
    total: int


class AdminUpdateIssueReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: IssueReportStatus
    reviewer_note: str | None = Field(default=None, max_length=1000)


AcademicReviewStatus = Literal["needs_review", "approved", "rejected"]


class AdminAcademicReviewQueueItem(BaseModel):
    id: uuid.UUID
    item_code: str
    subject_code: str
    unit_number: int | None
    topic_id: uuid.UUID | None
    current_interpretation: str
    reason_for_uncertainty: str
    proposed_resolution: str
    review_status: AcademicReviewStatus
    reviewer_note: str | None
    reviewed_at: datetime | None
    updated_at: datetime


class AdminAcademicReviewQueueResponse(BaseModel):
    items: list[AdminAcademicReviewQueueItem]
    total: int
    needs_review_count: int
    approved_count: int
    rejected_count: int


class AdminUpdateAcademicReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    review_status: AcademicReviewStatus
    reviewer_note: str | None = Field(default=None, max_length=1000)
