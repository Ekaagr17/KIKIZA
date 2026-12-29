"""SQLAlchemy 2.x models for PRAXIS LIVE jobs, durable SSE events, exercises & submissions."""

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from praxis_api.db.base import Base
from praxis_api.modules.curriculum.models import TimestampMixin

TERMINAL_JOB_STATUSES = frozenset(
    {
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
    }
)


class CodingExercise(TimestampMixin, Base):
    __tablename__ = "coding_exercises"
    __table_args__ = (
        CheckConstraint("language IN ('python', 'c', 'java')", name="lang_valid"),
        CheckConstraint("comparison_mode IN ('exact', 'trimmed_lines')", name="cmp_valid"),
        CheckConstraint("time_limit_ms BETWEEN 100 AND 5000", name="time_limit_range"),
        CheckConstraint("memory_limit_mib BETWEEN 32 AND 256", name="memory_limit_range"),
        CheckConstraint("trace_step_limit BETWEEN 10 AND 500", name="step_limit_range"),
        CheckConstraint("status IN ('draft', 'published')", name="status_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("practice_questions.id", ondelete="SET NULL")
    )
    language: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'python'"))
    title: Mapped[str] = mapped_column(Text, nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    starter_code: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    comparison_mode: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'trimmed_lines'")
    )
    time_limit_ms: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("3000"))
    memory_limit_mib: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("128")
    )
    trace_step_limit: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("500")
    )
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))


class CodingTestCase(Base):
    """Test case — expected_output NEVER leaves the trusted FastAPI process."""

    __tablename__ = "coding_test_cases"
    __table_args__ = (
        UniqueConstraint("exercise_id", "sequence_order", name="uq_coding_tests_exercise_order"),
        CheckConstraint("sequence_order >= 0", name="order_nonneg"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    exercise_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("coding_exercises.id", ondelete="CASCADE"), nullable=False, index=True
    )
    label: Mapped[str] = mapped_column(Text, nullable=False)
    stdin_text: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    expected_output: Mapped[str] = mapped_column(Text, nullable=False)
    is_hidden: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    hint_on_fail: Mapped[str | None] = mapped_column(Text)
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)

    def __repr__(self) -> str:
        return (
            f"CodingTestCase(id={self.id!r}, exercise_id={self.exercise_id!r}, "
            f"is_hidden={self.is_hidden!r})"
        )


class ExecutionJob(Base):
    __tablename__ = "execution_jobs"
    __table_args__ = (
        CheckConstraint("language IN ('python', 'c', 'java')", name="lang_valid"),
        CheckConstraint("mode IN ('run', 'trace', 'submit_tests')", name="mode_valid"),
        CheckConstraint("octet_length(source_code) <= 32768", name="source_size"),
        CheckConstraint("octet_length(stdin_text) <= 16384", name="stdin_size"),
        CheckConstraint(
            "status IN ("
            "'queued', 'running', 'succeeded', 'failed', 'timed_out', "
            "'memory_limit_exceeded', 'output_truncated', 'trace_truncated', "
            "'tracer_error', 'sandbox_error', 'worker_unavailable', 'cancelled'"
            ")",
            name="status_valid",
        ),
        CheckConstraint("attempt_count BETWEEN 0 AND 2", name="attempt_range"),
        Index(
            "ix_execution_jobs_queued",
            "created_at",
            postgresql_where=text("status = 'queued'"),
        ),
        Index("ix_execution_jobs_user_created", "user_id", text("created_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    topic_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"))
    exercise_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("coding_exercises.id", ondelete="SET NULL")
    )
    language: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'python'"))
    mode: Mapped[str] = mapped_column(Text, nullable=False)
    source_code: Mapped[str] = mapped_column(Text, nullable=False)
    stdin_text: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'queued'"))
    lease_token: Mapped[str | None] = mapped_column(Text)
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempt_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    worker_id: Mapped[str | None] = mapped_column(Text)
    stdout: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    stderr: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("''"))
    stdout_truncated: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    stderr_truncated: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    error_summary_json: Mapped[dict[str, object] | None] = mapped_column(JSONB)
    trace_json: Mapped[dict[str, object] | None] = mapped_column(JSONB)
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    cancel_requested: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    def __repr__(self) -> str:
        return f"ExecutionJob(id={self.id!r}, status={self.status!r}, mode={self.mode!r})"


class ExecutionJobEvent(Base):
    """Durable replayable event history paired with PostgreSQL LISTEN/NOTIFY for SSE."""

    __tablename__ = "execution_job_events"
    __table_args__ = (
        CheckConstraint("event_type IN ('status', 'trace_ready', 'terminal')", name="type_valid"),
        Index("ix_execution_job_events_job_id_seq", "job_id", "id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("execution_jobs.id", ondelete="CASCADE"), nullable=False
    )
    event_type: Mapped[str] = mapped_column(Text, nullable=False)
    payload_json: Mapped[dict[str, object]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class WorkerHeartbeat(Base):
    __tablename__ = "worker_heartbeats"

    worker_id: Mapped[str] = mapped_column(Text, primary_key=True)
    runtime_kind: Mapped[str] = mapped_column(Text, nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CodeSubmission(Base):
    """Append-only student submission record (protected by DB BEFORE UPDATE trigger)."""

    __tablename__ = "code_submissions"
    __table_args__ = (
        CheckConstraint(
            "passed_count >= 0 AND total_count >= 0 AND passed_count <= total_count",
            name="counts_valid",
        ),
        Index("ix_code_submissions_user_submitted", "user_id", text("submitted_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    exercise_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("coding_exercises.id", ondelete="RESTRICT"), nullable=False
    )
    execution_job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("execution_jobs.id", ondelete="CASCADE"), nullable=False
    )
    passed_count: Mapped[int] = mapped_column(Integer, nullable=False)
    total_count: Mapped[int] = mapped_column(Integer, nullable=False)
    all_passed: Mapped[bool] = mapped_column(Boolean, nullable=False)
    test_results_json: Mapped[list[dict[str, object]]] = mapped_column(
        JSONB, nullable=False, server_default=text("'[]'::jsonb")
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
