"""Pydantic v2 contracts for PRAXIS LIVE jobs, SSE events, and internal worker API."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ExecutionLanguage = Literal["python", "c", "java"]
ExecutionMode = Literal["run", "trace", "submit_tests"]
ExecutionStatus = Literal[
    "queued",
    "running",
    "succeeded",
    "failed",
    "timed_out",
    "memory_limit_exceeded",
    "output_truncated",
    "trace_truncated",
    "tracer_error",
    "sandbox_error",
    "worker_unavailable",
    "cancelled",
]
WorkerResultStatus = Literal[
    "succeeded",
    "failed",
    "timed_out",
    "memory_limit_exceeded",
    "output_truncated",
    "trace_truncated",
    "tracer_error",
    "sandbox_error",
    "cancelled",
]

MAX_SOURCE_BYTES = 32 * 1024
MAX_STDIN_BYTES = 16 * 1024
MAX_OUTPUT_BYTES = 64 * 1024
MAX_TRACE_BYTES = 512 * 1024


class CreateExecutionJobRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    language: ExecutionLanguage = "python"
    mode: Literal["run", "trace"] = "trace"
    source_code: str = Field(min_length=1, max_length=MAX_SOURCE_BYTES)
    stdin_text: str = Field(default="", max_length=MAX_STDIN_BYTES)
    topic_id: uuid.UUID | None = None

    @field_validator("source_code")
    @classmethod
    def check_source_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > MAX_SOURCE_BYTES:
            raise ValueError("Source code exceeds 32 KiB limit")
        return value

    @field_validator("stdin_text")
    @classmethod
    def check_stdin_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > MAX_STDIN_BYTES:
            raise ValueError("Standard input exceeds 16 KiB limit")
        return value


class ExecutionJobAccepted(BaseModel):
    job_id: uuid.UUID
    status: ExecutionStatus
    events_url: str


class ExecutionJobDetail(BaseModel):
    id: uuid.UUID
    language: ExecutionLanguage
    mode: ExecutionMode
    status: ExecutionStatus
    stdout: str
    stderr: str
    stdout_truncated: bool
    stderr_truncated: bool
    error_summary: dict[str, object] | None = None
    trace: dict[str, object] | None = None
    duration_ms: int | None = None
    cancel_requested: bool
    created_at: datetime
    finished_at: datetime | None = None


class WorkerClaimRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    worker_id: str = Field(min_length=1, max_length=80)
    runtime_kind: str = Field(default="docker-runc-dev", min_length=1, max_length=64)


class WorkerLimits(BaseModel):
    max_wall_seconds: float = Field(default=2.5, gt=0.1, le=5.0)
    hard_timeout_seconds: float = Field(default=3.0, gt=0.2, le=6.0)
    memory_limit_mib: int = Field(default=128, ge=32, le=256)
    cpus: float = Field(default=1.0, gt=0.1, le=2.0)
    pids_limit: int = Field(default=32, ge=8, le=64)
    max_steps: int = Field(default=500, ge=10, le=500)
    max_trace_bytes: int = Field(default=MAX_TRACE_BYTES, ge=1024, le=MAX_TRACE_BYTES)


class WorkerJobPayload(BaseModel):
    """Sent to worker coordinator — NEVER contains expected_output or user_id."""

    job_id: uuid.UUID
    lease_token: str
    language: ExecutionLanguage
    mode: ExecutionMode
    source_code: str
    stdin_text: str
    limits: WorkerLimits


class WorkerClaimResponse(BaseModel):
    job: WorkerJobPayload | None = None


class WorkerResultRequest(BaseModel):
    """Validated strictly as UNTRUSTED data from the worker coordinator."""

    model_config = ConfigDict(extra="forbid")

    lease_token: str = Field(min_length=16, max_length=128)
    status: WorkerResultStatus
    stdout: str = Field(default="", max_length=MAX_OUTPUT_BYTES + 1024)
    stderr: str = Field(default="", max_length=MAX_OUTPUT_BYTES + 1024)
    stdout_truncated: bool = False
    stderr_truncated: bool = False
    duration_ms: int = Field(default=0, ge=0, le=60_000)
    error_summary: dict[str, object] | None = None
    trace: dict[str, object] | None = None


class CodingSampleTestPublic(BaseModel):
    """Visible sample test case — hidden test inputs and expected outputs are NEVER exposed."""

    label: str
    stdin_text: str
    expected_output: str
    sequence_order: int = Field(ge=0)


class CodingExerciseSummary(BaseModel):
    id: uuid.UUID
    topic_id: uuid.UUID
    topic_slug: str
    topic_title: str
    language: ExecutionLanguage
    title: str
    comparison_mode: Literal["exact", "trimmed_lines"]
    time_limit_ms: int
    memory_limit_mib: int
    sample_test_count: int = Field(ge=0)
    hidden_test_count: int = Field(ge=0)
    is_demo: bool


class CodingExerciseListResponse(BaseModel):
    items: list[CodingExerciseSummary]
    total: int = Field(ge=0)
    execution_enabled: bool


class CodingExerciseDetail(BaseModel):
    id: uuid.UUID
    topic_id: uuid.UUID
    topic_slug: str
    topic_title: str
    language: ExecutionLanguage
    title: str
    prompt: str
    starter_code: str
    comparison_mode: Literal["exact", "trimmed_lines"]
    time_limit_ms: int
    memory_limit_mib: int
    trace_step_limit: int
    sample_tests: list[CodingSampleTestPublic]
    hidden_test_count: int = Field(ge=0)
    execution_enabled: bool
    is_demo: bool


class CodingExerciseSubmitRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_code: str = Field(min_length=1, max_length=MAX_SOURCE_BYTES)

    @field_validator("source_code")
    @classmethod
    def check_submit_source_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > MAX_SOURCE_BYTES:
            raise ValueError("Source code exceeds 32 KiB limit")
        return value


class CodingExerciseSubmitAccepted(BaseModel):
    exercise_id: uuid.UUID
    job_ids: list[uuid.UUID]
    total_tests: int = Field(ge=0)
    visible_tests: int = Field(ge=0)
    hidden_tests: int = Field(ge=0)


class CodingExerciseGradeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_ids: list[uuid.UUID] = Field(min_length=1, max_length=25)


class CodingTestResultPublic(BaseModel):
    label: str
    is_hidden: bool
    passed: bool
    actual_stdout: str | None = None
    expected_output: str | None = None
    hint_on_fail: str | None = None


class CodingSubmissionResponse(BaseModel):
    submission_id: uuid.UUID
    exercise_id: uuid.UUID
    execution_job_id: uuid.UUID
    passed_count: int = Field(ge=0)
    total_count: int = Field(ge=0)
    all_passed: bool
    test_results: list[CodingTestResultPublic]
    submitted_at: datetime


class CodingSubmissionListResponse(BaseModel):
    items: list[CodingSubmissionResponse]
    total: int = Field(ge=0)
