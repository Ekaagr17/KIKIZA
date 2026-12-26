"""Pydantic v2 contracts for answer-hidden questions, demo check, and student attempts."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

DifficultyLevel = Literal["introductory", "foundational", "intermediate", "advanced"]
QuestionType = Literal[
    "mcq",
    "predict_output",
    "debug_python",
    "coding_python",
    "numerical",
    "conceptual",
    "true_false",
    "application",
    "multi_select",
    "code_output",
    "debugging",
]


class PracticeQuestionPublic(BaseModel):
    """Student-visible question — NEVER includes correct answers, tolerance, or explanation."""

    id: uuid.UUID
    topic_id: uuid.UUID
    code: str
    question_type: QuestionType
    prompt: str
    options: list[str]
    difficulty: DifficultyLevel
    sequence_order: int = Field(ge=0)
    marks: int = Field(default=1, ge=1)
    expects_multi_select: bool = False
    has_numerical_input: bool = False
    is_demo: bool


class PracticeQuestionListResponse(BaseModel):
    topic_slug: str
    items: list[PracticeQuestionPublic]
    total: int = Field(ge=0)


class DemoCheckRequest(BaseModel):
    """Stateless check for unauthenticated local demo mode (saves nothing)."""

    model_config = ConfigDict(extra="forbid")

    question_id: uuid.UUID
    selected_option_index: int | None = Field(default=None, ge=0, le=50)
    selected_option_indices: list[int] | None = Field(default=None, max_length=50)
    submitted_numerical: float | None = Field(default=None, allow_inf_nan=False)


class DemoCheckResponse(BaseModel):
    question_id: uuid.UUID
    is_correct: bool
    explanation: str


class AttemptSubmitRequest(BaseModel):
    """Authenticated attempt submission (user_id is strictly derived from session)."""

    model_config = ConfigDict(extra="forbid")

    selected_option_index: int | None = Field(default=None, ge=0, le=50)
    selected_option_indices: list[int] | None = Field(default=None, max_length=50)
    submitted_numerical: float | None = Field(default=None, allow_inf_nan=False)


class AttemptSubmitResponse(BaseModel):
    attempt_id: uuid.UUID
    question_id: uuid.UUID
    selected_option_index: int = Field(ge=0)
    selected_option_indices: list[int] | None = None
    submitted_numerical: float | None = None
    is_correct: bool
    explanation: str
    submitted_at: datetime


class AttemptHistoryItem(BaseModel):
    attempt_id: uuid.UUID
    question_id: uuid.UUID
    question_code: str
    question_prompt: str
    topic_slug: str
    topic_title: str
    selected_option_index: int = Field(ge=0)
    selected_option_indices: list[int] | None = None
    submitted_numerical: float | None = None
    is_correct: bool
    submitted_at: datetime


class AttemptHistoryResponse(BaseModel):
    items: list[AttemptHistoryItem]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)


class PracticeCatalogItem(BaseModel):
    """Answer-hidden question item enriched with topic/subject context for Practice Hub."""

    id: uuid.UUID
    topic_id: uuid.UUID
    topic_slug: str
    topic_title: str
    subject_slug: str
    subject_title: str
    semester_number: int = Field(ge=1, le=8)
    code: str
    question_type: QuestionType
    prompt: str
    options: list[str]
    difficulty: DifficultyLevel
    sequence_order: int = Field(ge=0)
    marks: int = Field(default=1, ge=1)
    expects_multi_select: bool = False
    has_numerical_input: bool = False
    is_demo: bool


class PracticeCatalogResponse(BaseModel):
    items: list[PracticeCatalogItem]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)


class MistakeItem(BaseModel):
    """Question whose most recent attempt by the signed-in student was incorrect."""

    question_id: uuid.UUID
    question_code: str
    prompt: str
    options: list[str]
    difficulty: DifficultyLevel
    topic_slug: str
    topic_title: str
    subject_slug: str
    subject_title: str
    wrong_attempts_count: int = Field(ge=1)
    last_submitted_at: datetime


class MistakeBankResponse(BaseModel):
    items: list[MistakeItem]
    total: int = Field(ge=0)
