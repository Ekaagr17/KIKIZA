"""Auth, opaque sessions, PostgreSQL rate limiting, graded practice, and student progress.

Revision ID: 0002_auth_and_student_progress
Revises: 0001_curriculum_foundation
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_auth_and_student_progress"
down_revision: str | None = "0001_curriculum_foundation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("display_name", sa.Text(), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("role", sa.Text(), server_default=sa.text("'student'"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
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
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint("email", name=op.f("uq_users_email")),
        sa.CheckConstraint(
            "email = lower(btrim(email)) AND position('@' in email) > 1",
            name=op.f("ck_users_email_normalized"),
        ),
        sa.CheckConstraint(
            "char_length(btrim(display_name)) BETWEEN 1 AND 80",
            name=op.f("ck_users_display_name_length"),
        ),
        sa.CheckConstraint("role IN ('student', 'admin')", name=op.f("ck_users_role_valid")),
    )

    op.create_table(
        "user_sessions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.Text(), nullable=False),
        sa.Column("csrf_token", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "last_seen_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_user_sessions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_sessions")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_user_sessions_token_hash")),
        sa.CheckConstraint(
            "token_hash ~ '^[0-9a-f]{64}$'",
            name=op.f("ck_user_sessions_token_hash_hex64"),
        ),
        sa.CheckConstraint(
            "char_length(csrf_token) >= 32",
            name=op.f("ck_user_sessions_csrf_token_length"),
        ),
        sa.CheckConstraint(
            "expires_at > created_at",
            name=op.f("ck_user_sessions_expires_after_created"),
        ),
    )
    op.create_index(
        "ix_user_sessions_active_user",
        "user_sessions",
        ["user_id"],
        unique=False,
        postgresql_where=sa.text("revoked_at IS NULL"),
    )

    op.create_table(
        "auth_rate_limit_buckets",
        sa.Column("bucket_key", sa.Text(), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempt_count", sa.Integer(), nullable=False),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("bucket_key", name=op.f("pk_auth_rate_limit_buckets")),
        sa.CheckConstraint(
            "bucket_key ~ '^[0-9a-f]{64}$'",
            name=op.f("ck_auth_rate_limit_buckets_bucket_key_hex64"),
        ),
        sa.CheckConstraint(
            "attempt_count >= 0",
            name=op.f("ck_auth_rate_limit_buckets_attempt_count_nonneg"),
        ),
    )

    op.create_table(
        "practice_questions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("question_type", sa.Text(), server_default=sa.text("'mcq'"), nullable=False),
        sa.Column("prompt", sa.Text(), nullable=False),
        sa.Column("options_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("correct_option_index", sa.Integer(), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column(
            "difficulty",
            sa.Text(),
            server_default=sa.text("'foundational'"),
            nullable=False,
        ),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.Column("origin_kind", sa.Text(), nullable=False),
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
            name=op.f("fk_practice_questions_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practice_questions")),
        sa.UniqueConstraint("topic_id", "code", name="uq_practice_questions_topic_code"),
        sa.UniqueConstraint("topic_id", "sequence_order", name="uq_practice_questions_topic_order"),
        sa.CheckConstraint(
            "question_type IN ('mcq')",
            name=op.f("ck_practice_questions_question_type_valid"),
        ),
        sa.CheckConstraint(
            "difficulty IN ('introductory', 'foundational', 'intermediate', 'advanced')",
            name=op.f("ck_practice_questions_difficulty_valid"),
        ),
        sa.CheckConstraint(
            "origin_kind IN ('authored', 'demo', 'ai_draft')",
            name=op.f("ck_practice_questions_origin_kind_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'reviewed', 'published')",
            name=op.f("ck_practice_questions_status_valid"),
        ),
        sa.CheckConstraint(
            "sequence_order >= 0",
            name=op.f("ck_practice_questions_sequence_order_nonneg"),
        ),
        sa.CheckConstraint(
            "jsonb_typeof(options_json) = 'array' AND jsonb_array_length(options_json) >= 2",
            name=op.f("ck_practice_questions_options_array_min2"),
        ),
        sa.CheckConstraint(
            "correct_option_index >= 0 AND correct_option_index < jsonb_array_length(options_json)",
            name=op.f("ck_practice_questions_correct_option_in_bounds"),
        ),
    )
    op.create_index(
        op.f("ix_practice_questions_topic_id"),
        "practice_questions",
        ["topic_id"],
        unique=False,
    )
    op.create_index(
        "ix_practice_questions_student_visible",
        "practice_questions",
        ["topic_id", "sequence_order"],
        unique=False,
        postgresql_where=sa.text("status = 'published' AND origin_kind <> 'ai_draft'"),
    )

    op.create_table(
        "question_attempts",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("question_id", sa.Uuid(), nullable=False),
        sa.Column("selected_option_index", sa.Integer(), nullable=False),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column(
            "submitted_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_question_attempts_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["practice_questions.id"],
            name=op.f("fk_question_attempts_question_id_practice_questions"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_question_attempts")),
        sa.CheckConstraint(
            "selected_option_index >= 0",
            name=op.f("ck_question_attempts_selected_option_nonneg"),
        ),
    )
    op.create_index(
        op.f("ix_question_attempts_question_id"),
        "question_attempts",
        ["question_id"],
        unique=False,
    )
    op.create_index(
        "ix_question_attempts_user_submitted",
        "question_attempts",
        ["user_id", sa.text("submitted_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_question_attempts_user_question_submitted",
        "question_attempts",
        ["user_id", "question_id", sa.text("submitted_at DESC")],
        unique=False,
    )

    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_question_attempt_update()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            RAISE EXCEPTION 'question_attempts rows are append-only and cannot be updated';
        END;
        $$;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_question_attempts_no_update
        BEFORE UPDATE ON question_attempts
        FOR EACH ROW
        EXECUTE FUNCTION prevent_question_attempt_update();
        """
    )

    op.create_table(
        "student_topic_progress",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'in_progress'"), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "last_viewed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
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
            ["user_id"],
            ["users.id"],
            name=op.f("fk_student_topic_progress_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_student_topic_progress_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_student_topic_progress")),
        sa.UniqueConstraint("user_id", "topic_id", name="uq_student_progress_user_topic"),
        sa.CheckConstraint(
            "status IN ('not_started', 'in_progress', 'completed')",
            name=op.f("ck_student_topic_progress_status_valid"),
        ),
        sa.CheckConstraint(
            "(status = 'completed') = (completed_at IS NOT NULL)",
            name=op.f("ck_student_topic_progress_completed_at_consistency"),
        ),
    )
    op.create_index(
        op.f("ix_student_topic_progress_topic_id"),
        "student_topic_progress",
        ["topic_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_student_topic_progress_topic_id"), table_name="student_topic_progress")
    op.drop_table("student_topic_progress")

    op.execute("DROP TRIGGER IF EXISTS trg_question_attempts_no_update ON question_attempts;")
    op.execute("DROP FUNCTION IF EXISTS prevent_question_attempt_update();")
    op.drop_index("ix_question_attempts_user_question_submitted", table_name="question_attempts")
    op.drop_index("ix_question_attempts_user_submitted", table_name="question_attempts")
    op.drop_index(op.f("ix_question_attempts_question_id"), table_name="question_attempts")
    op.drop_table("question_attempts")

    op.drop_index("ix_practice_questions_student_visible", table_name="practice_questions")
    op.drop_index(op.f("ix_practice_questions_topic_id"), table_name="practice_questions")
    op.drop_table("practice_questions")

    op.drop_table("auth_rate_limit_buckets")

    op.drop_index("ix_user_sessions_active_user", table_name="user_sessions")
    op.drop_table("user_sessions")

    op.drop_table("users")
