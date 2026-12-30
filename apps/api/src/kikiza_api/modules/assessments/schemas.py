"""Pydantic v2 contracts for assessments, timed sessions, and server-side grading."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

AssessmentKind = Literal["topic_quiz", "unit_test", "mock_exam"]
AssessmentStatus = Literal["draft", "published"]
SessionStatus = Literal["in_progress", "submitted", "expired"]


class AssessmentSummary(BaseModel):
    """Public/student assessment catalog item — never contains answer keys."""

    id: uuid.UUID
    slug: str
    title: str
    description: str | None = None
    subject_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    assessment_kind: AssessmentKind
    time_limit_minutes: int = Field(ge=5, le=180)
    passing_score_pct: int = Field(ge=0, le=100)
    question_count: int = Field(ge=0)
    total_points: int = Field(ge=0)
    is_demo: bool


class AssessmentListResponse(BaseModel):
    items: list[AssessmentSummary]
    total: int = Field(ge=0)


class AssessmentQuestionPublic(BaseModel):
    """Student-visible assessment question — NEVER includes correct_option_index or explanation."""

    question_id: uuid.UUID
    question_type: str
    prompt: str
    options: list[str]
    points: int = Field(ge=1, le=20)
    sequence_order: int = Field(ge=0)
    difficulty: str


class AssessmentDetailResponse(BaseModel):
    """Public/student assessment detail with answer-hidden questions."""

    id: uuid.UUID
    slug: str
    title: str
    description: str | None = None
    subject_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    assessment_kind: AssessmentKind
    time_limit_minutes: int = Field(ge=5, le=180)
    passing_score_pct: int = Field(ge=0, le=100)
    total_points: int = Field(ge=0)
    is_demo: bool
    questions: list[AssessmentQuestionPublic]


class AssessmentAnswerSubmission(BaseModel):
    """One submitted MCQ answer (scoring fields are strictly forbidden)."""

    model_config = ConfigDict(extra="forbid")

    question_id: uuid.UUID
    selected_option_index: int = Field(ge=0, le=50)


class AssessmentSubmitRequest(BaseModel):
    """Assessment submission payload (client-supplied scores or ownership are rejected)."""

    model_config = ConfigDict(extra="forbid")

    answers: list[AssessmentAnswerSubmission] = Field(default_factory=list, max_length=200)

    @field_validator("answers")
    @classmethod
    def _reject_duplicate_question_ids(
        cls, value: list[AssessmentAnswerSubmission]
    ) -> list[AssessmentAnswerSubmission]:
        seen: set[uuid.UUID] = set()
        for item in value:
            if item.question_id in seen:
                raise ValueError("Duplicate question_id in answers")
            seen.add(item.question_id)
        return value


class AssessmentSessionStartResponse(BaseModel):
    """Newly created timed session with answer-hidden questions."""

    session_id: uuid.UUID
    assessment_id: uuid.UUID
    assessment_slug: str
    assessment_title: str
    status: SessionStatus
    started_at: datetime
    expires_at: datetime
    total_points: int = Field(ge=0)
    passing_score_pct: int = Field(ge=0, le=100)
    questions: list[AssessmentQuestionPublic]


class AssessmentSessionSummary(BaseModel):
    """Signed-in student's assessment session history entry."""

    session_id: uuid.UUID
    assessment_id: uuid.UUID
    assessment_slug: str
    assessment_title: str
    assessment_kind: AssessmentKind
    status: SessionStatus
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None = None
    earned_points: int = Field(ge=0)
    total_points: int = Field(ge=0)
    score_pct: int = Field(ge=0, le=100)
    passed: bool


class AssessmentSessionListResponse(BaseModel):
    items: list[AssessmentSessionSummary]
    total: int = Field(ge=0)


class AssessmentQuestionResult(BaseModel):
    """Per-question feedback revealed ONLY after a session is submitted or expired."""

    question_id: uuid.UUID
    prompt: str
    options: list[str] = Field(default_factory=list)
    selected_option_index: int | None = None
    is_correct: bool
    points_possible: int = Field(ge=1, le=20)
    points_earned: int = Field(ge=0)
    explanation: str
    answered_at: datetime | None = None


class AssessmentSessionDetailResponse(BaseModel):
    """Student-owned session detail (explanations hidden while in_progress)."""

    session_id: uuid.UUID
    assessment_id: uuid.UUID
    assessment_slug: str
    assessment_title: str
    assessment_kind: AssessmentKind
    status: SessionStatus
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None = None
    earned_points: int = Field(ge=0)
    total_points: int = Field(ge=0)
    score_pct: int = Field(ge=0, le=100)
    passing_score_pct: int = Field(ge=0, le=100)
    passed: bool
    questions: list[AssessmentQuestionPublic] | None = None
    results: list[AssessmentQuestionResult] | None = None


class AssessmentSubmitResponse(BaseModel):
    """Server-graded submission outcome with post-submission explanations."""

    session_id: uuid.UUID
    assessment_slug: str
    status: Literal["submitted", "expired"]
    submitted_at: datetime
    earned_points: int = Field(ge=0)
    total_points: int = Field(ge=0)
    score_pct: int = Field(ge=0, le=100)
    passing_score_pct: int = Field(ge=0, le=100)
    passed: bool
    results: list[AssessmentQuestionResult]
