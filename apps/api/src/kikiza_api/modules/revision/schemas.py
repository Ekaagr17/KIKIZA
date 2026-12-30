"""Pydantic v2 contracts for SM-2 spaced revision and the grounded AI tutor."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CardDifficulty = Literal["introductory", "foundational", "intermediate", "advanced"]
CardOriginKind = Literal["authored", "demo", "student"]
CardStatus = Literal["draft", "published"]
TutorMode = Literal["offline_grounded", "live_llm", "offline_fallback"]


class CreateRevisionCardRequest(BaseModel):
    """Personal flashcard creation request (owner is derived strictly from session)."""

    model_config = ConfigDict(extra="forbid")

    topic_slug: str = Field(min_length=1, max_length=120)
    front_text: str = Field(min_length=1, max_length=2000)
    back_text: str = Field(min_length=1, max_length=4000)
    difficulty: CardDifficulty = "foundational"

    @field_validator("topic_slug", "front_text", "back_text")
    @classmethod
    def _strip_and_require_nonempty(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field must not be blank")
        return stripped


class ReviewCardRequest(BaseModel):
    """SM-2 recall quality rating submitted after reviewing a flashcard."""

    model_config = ConfigDict(extra="forbid")

    quality: int = Field(ge=0, le=5)


class RevisionCardStateResponse(BaseModel):
    repetitions: int = Field(ge=0)
    interval_days: int = Field(ge=1)
    ease_factor: float = Field(ge=1.3)
    due_at: datetime
    last_reviewed_at: datetime | None = None


class RevisionCardResponse(BaseModel):
    id: uuid.UUID
    topic_id: uuid.UUID
    topic_slug: str
    topic_title: str
    is_personal: bool
    front_text: str
    back_text: str
    difficulty: CardDifficulty
    origin_kind: CardOriginKind
    status: CardStatus
    state: RevisionCardStateResponse | None = None
    created_at: datetime
    updated_at: datetime


class RevisionCardListResponse(BaseModel):
    items: list[RevisionCardResponse]
    total: int = Field(ge=0)


class ReviewCardResponse(BaseModel):
    card_id: uuid.UUID
    quality: int = Field(ge=0, le=5)
    previous_interval_days: int = Field(ge=0)
    new_interval_days: int = Field(ge=1)
    reviewed_at: datetime
    state: RevisionCardStateResponse


class ReviewHistoryItem(BaseModel):
    review_id: uuid.UUID
    card_id: uuid.UUID
    topic_slug: str
    topic_title: str
    front_text: str
    quality: int = Field(ge=0, le=5)
    previous_interval_days: int = Field(ge=0)
    new_interval_days: int = Field(ge=1)
    reviewed_at: datetime


class ReviewHistoryResponse(BaseModel):
    items: list[ReviewHistoryItem]
    total: int = Field(ge=0)


class TutorQuestionRequest(BaseModel):
    """Grounded Socratic tutor question scoped to a single approved topic."""

    model_config = ConfigDict(extra="forbid")

    topic_slug: str = Field(min_length=1, max_length=120)
    question: str = Field(min_length=3, max_length=2000)
    student_code: str | None = Field(default=None, max_length=4000)

    @field_validator("topic_slug", "question")
    @classmethod
    def _strip_required(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field must not be blank")
        return stripped

    @model_validator(mode="after")
    def _enforce_combined_prompt_limit(self) -> TutorQuestionRequest:
        total_chars = len(self.question) + len(self.student_code or "")
        if total_chars > 4000:
            raise ValueError("Combined question and code length must not exceed 4000 characters")
        return self


class TutorCitationResponse(BaseModel):
    block_id: str
    topic_slug: str
    pillar: str
    title: str
    excerpt: str


class TutorQuestionResponse(BaseModel):
    mode: TutorMode
    topic_slug: str
    grounded: bool
    refused: bool
    answer: str
    guiding_question: str | None = None
    citations: list[TutorCitationResponse]
    redacted_input_applied: bool
    injection_detected: bool
