"""Pydantic v2 response schemas for admin-only operational oversight routes."""

import uuid
from datetime import datetime

from pydantic import BaseModel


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
