"""Pydantic v2 response schemas for read-only curriculum & demo endpoints."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ContentPillar = Literal["learn", "visualize", "experiment", "practice", "revise"]
ContentOriginKind = Literal["authored", "demo", "ai_draft"]
PrerequisiteRelation = Literal["required", "recommended"]
DifficultyLevel = Literal["introductory", "foundational", "intermediate", "advanced"]


class CurriculumVersionSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    programme_key: str
    version_code: str
    title: str
    is_demo: bool
    approved_at: datetime | None = None


class SemesterSummary(BaseModel):
    id: uuid.UUID
    semester_number: int = Field(ge=1, le=8)
    title: str
    summary: str | None = None
    subject_count: int = Field(ge=0)
    is_demo: bool


class SemesterListResponse(BaseModel):
    curriculum_version: CurriculumVersionSummary | None = None
    items: list[SemesterSummary]
    total: int = Field(ge=0)


class SubjectSummary(BaseModel):
    id: uuid.UUID
    semester_id: uuid.UUID
    semester_number: int = Field(ge=1, le=8)
    code: str
    slug: str
    title: str
    summary: str | None = None
    credits: float | None = None
    category: str | None = None
    unit_count: int = Field(ge=0)
    topic_count: int = Field(ge=0)
    is_demo: bool


class SubjectListResponse(BaseModel):
    items: list[SubjectSummary]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)


class TopicSummary(BaseModel):
    id: uuid.UUID
    slug: str
    title: str
    summary: str | None = None
    sequence_order: int = Field(ge=0)
    estimated_minutes: int | None = None
    difficulty: DifficultyLevel
    is_demo: bool
    prerequisite_slugs: list[str] = Field(default_factory=list)


class UnitDetail(BaseModel):
    id: uuid.UUID
    unit_number: int = Field(ge=1)
    title: str
    summary: str | None = None
    sequence_order: int = Field(ge=0)
    estimated_hours: float | None = None
    is_demo: bool
    topics: list[TopicSummary]


class SubjectDetailResponse(BaseModel):
    id: uuid.UUID
    code: str
    slug: str
    title: str
    summary: str | None = None
    credits: float | None = None
    category: str | None = None
    semester_number: int = Field(ge=1, le=8)
    semester_title: str
    is_demo: bool
    units: list[UnitDetail]


class PrerequisiteRef(BaseModel):
    topic_id: uuid.UUID
    slug: str
    title: str
    relation_type: PrerequisiteRelation


class ContentBlockResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    pillar: ContentPillar
    content_kind: str
    title: str
    body_markdown: str | None = None
    payload_json: dict[str, object]
    sequence_order: int = Field(ge=0)
    origin_kind: ContentOriginKind


class ProvenanceSummary(BaseModel):
    source_title: str
    source_type: str
    license_classification: str
    section_ref: str | None = None
    page_range: str | None = None
    verification_status: str
    reviewed_by: str | None = None


class TopicDetailResponse(BaseModel):
    id: uuid.UUID
    slug: str
    title: str
    summary: str | None = None
    estimated_minutes: int | None = None
    difficulty: DifficultyLevel
    is_demo: bool
    subject_slug: str
    subject_title: str
    semester_number: int = Field(ge=1, le=8)
    unit_number: int = Field(ge=1)
    unit_title: str
    prerequisites: list[PrerequisiteRef]
    content_blocks: list[ContentBlockResponse]
    provenance: list[ProvenanceSummary]
    prev_topic_slug: str | None = None
    next_topic_slug: str | None = None
