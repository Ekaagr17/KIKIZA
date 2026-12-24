"""PRAXIS LIVE execution jobs, durable SSE event history, worker heartbeats & coding exercises.

Revision ID: 0004_praxis_live
Revises: 0003_curriculum_full_cse
Create Date: 2026-12-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_praxis_live"
down_revision: str | None = "0003_curriculum_full_cse"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JOB_STATUS_CHECK = (
    "status IN ("
    "'queued', 'running', 'succeeded', 'failed', 'timed_out', "
    "'memory_limit_exceeded', 'output_truncated', 'trace_truncated', "
    "'tracer_error', 'sandbox_error', 'worker_unavailable', 'cancelled'"
    ")"
)


def upgrade() -> None:
    op.create_table(
        "coding_exercises",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("question_id", sa.Uuid(), nullable=True),
        sa.Column("language", sa.Text(), server_default=sa.text("'python'"), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("prompt", sa.Text(), nullable=False),
        sa.Column("starter_code", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column(
            "comparison_mode",
            sa.Text(),
            server_default=sa.text("'trimmed_lines'"),
            nullable=False,
        ),
        sa.Column("time_limit_ms", sa.Integer(), server_default=sa.text("3000"), nullable=False),
        sa.Column("memory_limit_mib", sa.Integer(), server_default=sa.text("128"), nullable=False),
        sa.Column("trace_step_limit", sa.Integer(), server_default=sa.text("500"), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("is_demo", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_coding_exercises_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["practice_questions.id"],
            name=op.f("fk_coding_exercises_question_id_practice_questions"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_coding_exercises")),
        sa.CheckConstraint("language IN ('python')", name=op.f("ck_coding_exercises_lang_valid")),
        sa.CheckConstraint(
            "comparison_mode IN ('exact', 'trimmed_lines')",
            name=op.f("ck_coding_exercises_cmp_valid"),
        ),
        sa.CheckConstraint(
            "time_limit_ms BETWEEN 100 AND 5000",
            name=op.f("ck_coding_exercises_time_limit_range"),
        ),
        sa.CheckConstraint(
            "memory_limit_mib BETWEEN 32 AND 256",
            name=op.f("ck_coding_exercises_memory_limit_range"),
        ),
        sa.CheckConstraint(
            "trace_step_limit BETWEEN 10 AND 500",
            name=op.f("ck_coding_exercises_step_limit_range"),
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'published')",
            name=op.f("ck_coding_exercises_status_valid"),
        ),
    )
    op.create_index(op.f("ix_coding_exercises_topic_id"), "coding_exercises", ["topic_id"])

    op.create_table(
        "coding_test_cases",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("exercise_id", sa.Uuid(), nullable=False),
        sa.Column("label", sa.Text(), nullable=False),
        sa.Column("stdin_text", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column("expected_output", sa.Text(), nullable=False),
        sa.Column("is_hidden", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("hint_on_fail", sa.Text(), nullable=True),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["exercise_id"],
            ["coding_exercises.id"],
            name=op.f("fk_coding_test_cases_exercise_id_coding_exercises"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_coding_test_cases")),
        sa.UniqueConstraint("exercise_id", "sequence_order", name="uq_coding_tests_exercise_order"),
        sa.CheckConstraint("sequence_order >= 0", name=op.f("ck_coding_test_cases_order_nonneg")),
    )
    op.create_index(op.f("ix_coding_test_cases_exercise_id"), "coding_test_cases", ["exercise_id"])

    op.create_table(
        "execution_jobs",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=True),
        sa.Column("exercise_id", sa.Uuid(), nullable=True),
        sa.Column("language", sa.Text(), server_default=sa.text("'python'"), nullable=False),
        sa.Column("mode", sa.Text(), nullable=False),
        sa.Column("source_code", sa.Text(), nullable=False),
        sa.Column("stdin_text", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'queued'"), nullable=False),
        sa.Column("lease_token", sa.Text(), nullable=True),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("attempt_count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("worker_id", sa.Text(), nullable=True),
        sa.Column("stdout", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column("stderr", sa.Text(), server_default=sa.text("''"), nullable=False),
        sa.Column(
            "stdout_truncated", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column(
            "stderr_truncated", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column("error_summary_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("trace_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column(
            "cancel_requested", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_execution_jobs_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_execution_jobs_topic_id_topics"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["exercise_id"],
            ["coding_exercises.id"],
            name=op.f("fk_execution_jobs_exercise_id_coding_exercises"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_execution_jobs")),
        sa.CheckConstraint("language IN ('python')", name=op.f("ck_execution_jobs_lang_valid")),
        sa.CheckConstraint(
            "mode IN ('run', 'trace', 'submit_tests')",
            name=op.f("ck_execution_jobs_mode_valid"),
        ),
        sa.CheckConstraint(
            "octet_length(source_code) <= 32768",
            name=op.f("ck_execution_jobs_source_size"),
        ),
        sa.CheckConstraint(
            "octet_length(stdin_text) <= 16384",
            name=op.f("ck_execution_jobs_stdin_size"),
        ),
        sa.CheckConstraint(_JOB_STATUS_CHECK, name=op.f("ck_execution_jobs_status_valid")),
        sa.CheckConstraint(
            "attempt_count BETWEEN 0 AND 2",
            name=op.f("ck_execution_jobs_attempt_range"),
        ),
    )
    op.create_index(
        "ix_execution_jobs_queued",
        "execution_jobs",
        ["created_at"],
        unique=False,
        postgresql_where=sa.text("status = 'queued'"),
    )
    op.create_index(
        "ix_execution_jobs_user_created",
        "execution_jobs",
        ["user_id", sa.text("created_at DESC")],
        unique=False,
    )

    op.create_table(
        "execution_job_events",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("event_type", sa.Text(), nullable=False),
        sa.Column(
            "payload_json",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["execution_jobs.id"],
            name=op.f("fk_execution_job_events_job_id_execution_jobs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_execution_job_events")),
        sa.CheckConstraint(
            "event_type IN ('status', 'trace_ready', 'terminal')",
            name=op.f("ck_execution_job_events_type_valid"),
        ),
    )
    op.create_index(
        "ix_execution_job_events_job_id_seq",
        "execution_job_events",
        ["job_id", "id"],
        unique=False,
    )

    op.create_table(
        "worker_heartbeats",
        sa.Column("worker_id", sa.Text(), nullable=False),
        sa.Column("runtime_kind", sa.Text(), nullable=False),
        sa.Column(
            "last_seen_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("worker_id", name=op.f("pk_worker_heartbeats")),
    )

    op.create_table(
        "code_submissions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("exercise_id", sa.Uuid(), nullable=False),
        sa.Column("execution_job_id", sa.Uuid(), nullable=False),
        sa.Column("passed_count", sa.Integer(), nullable=False),
        sa.Column("total_count", sa.Integer(), nullable=False),
        sa.Column("all_passed", sa.Boolean(), nullable=False),
        sa.Column(
            "test_results_json",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "submitted_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_code_submissions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["exercise_id"],
            ["coding_exercises.id"],
            name=op.f("fk_code_submissions_exercise_id_coding_exercises"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["execution_job_id"],
            ["execution_jobs.id"],
            name=op.f("fk_code_submissions_execution_job_id_execution_jobs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_code_submissions")),
        sa.CheckConstraint(
            "passed_count >= 0 AND total_count >= 0 AND passed_count <= total_count",
            name=op.f("ck_code_submissions_counts_valid"),
        ),
    )
    op.create_index(
        "ix_code_submissions_user_submitted",
        "code_submissions",
        ["user_id", sa.text("submitted_at DESC")],
        unique=False,
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_code_submission_update()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            RAISE EXCEPTION 'code_submissions rows are append-only and cannot be updated';
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_code_submissions_no_update
        BEFORE UPDATE ON code_submissions
        FOR EACH ROW
        EXECUTE FUNCTION prevent_code_submission_update();
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_code_submissions_no_update ON code_submissions;")
    op.execute("DROP FUNCTION IF EXISTS prevent_code_submission_update();")
    op.drop_index("ix_code_submissions_user_submitted", table_name="code_submissions")
    op.drop_table("code_submissions")

    op.drop_table("worker_heartbeats")

    op.drop_index("ix_execution_job_events_job_id_seq", table_name="execution_job_events")
    op.drop_table("execution_job_events")

    op.drop_index("ix_execution_jobs_user_created", table_name="execution_jobs")
    op.drop_index("ix_execution_jobs_queued", table_name="execution_jobs")
    op.drop_table("execution_jobs")

    op.drop_index(op.f("ix_coding_test_cases_exercise_id"), table_name="coding_test_cases")
    op.drop_table("coding_test_cases")

    op.drop_index(op.f("ix_coding_exercises_topic_id"), table_name="coding_exercises")
    op.drop_table("coding_exercises")
