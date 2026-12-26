"""PRAXIS v6 platform integration: Unit 0, extended question types, reading position, and academic review queue.

Revision ID: 0008_v6_platform_integration
Revises: 0007_student_workspace_tools
Create Date: 2026-12-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0008_v6_platform_integration"
down_revision: str | None = "0007_student_workspace_tools"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_OLD_Q_TYPE_CHECK = "question_type IN ('mcq', 'predict_output', 'debug_python', 'coding_python')"
_NEW_Q_TYPE_CHECK = (
    "question_type IN ("
    "'mcq', 'predict_output', 'debug_python', 'coding_python', "
    "'numerical', 'conceptual', 'true_false', 'application', "
    "'multi_select', 'code_output', 'debugging'"
    ")"
)


def upgrade() -> None:
    # 1. Allow legitimate introductory Unit 0 sections (unit_number >= 0).
    op.drop_constraint("unit_number_pos", "units", type_="check")
    op.create_check_constraint("unit_number_nonneg", "units", "unit_number >= 0")

    # 2. Extend practice_questions for all 8 v5/v5.2 question types without losing existing constraints.
    op.drop_constraint("question_type_valid", "practice_questions", type_="check")
    op.create_check_constraint("question_type_valid", "practice_questions", _NEW_Q_TYPE_CHECK)
    op.add_column(
        "practice_questions",
        sa.Column("correct_indices_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "practice_questions",
        sa.Column("tolerance", sa.Numeric(12, 6), nullable=True),
    )
    op.add_column(
        "practice_questions",
        sa.Column("marks", sa.Integer(), server_default=sa.text("1"), nullable=False),
    )
    op.create_check_constraint("marks_pos", "practice_questions", "marks >= 1")

    # 3. Track reading scroll progress on student_topic_progress (reusing existing table).
    op.add_column(
        "student_topic_progress",
        sa.Column("scroll_pct", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.create_check_constraint(
        "scroll_pct_range", "student_topic_progress", "scroll_pct BETWEEN 0 AND 100"
    )

    # 4. Admin-only persisted Academic Review Queue (zero auto-approvals; never exposed to students).
    op.create_table(
        "academic_review_items",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("item_code", sa.Text(), nullable=False),
        sa.Column("subject_code", sa.Text(), nullable=False),
        sa.Column("unit_number", sa.Integer(), nullable=True),
        sa.Column("topic_id", sa.Uuid(), nullable=True),
        sa.Column("current_interpretation", sa.Text(), nullable=False),
        sa.Column("reason_for_uncertainty", sa.Text(), nullable=False),
        sa.Column("proposed_resolution", sa.Text(), nullable=False),
        sa.Column(
            "review_status", sa.Text(), server_default=sa.text("'needs_review'"), nullable=False
        ),
        sa.Column("reviewer_user_id", sa.Uuid(), nullable=True),
        sa.Column("reviewer_note", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint(
            "review_status IN ('needs_review', 'approved', 'rejected')",
            name="review_status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_academic_review_items_topic_id_topics"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["reviewer_user_id"],
            ["users.id"],
            name=op.f("fk_academic_review_items_reviewer_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_academic_review_items")),
        sa.UniqueConstraint("item_code", name="uq_academic_review_items_code"),
    )
    op.create_index(
        "ix_academic_review_items_status_subject",
        "academic_review_items",
        ["review_status", "subject_code"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_academic_review_items_status_subject", table_name="academic_review_items")
    op.drop_table("academic_review_items")

    op.drop_constraint("scroll_pct_range", "student_topic_progress", type_="check")
    op.drop_column("student_topic_progress", "scroll_pct")

    op.drop_constraint("marks_pos", "practice_questions", type_="check")
    op.drop_column("practice_questions", "marks")
    op.drop_column("practice_questions", "tolerance")
    op.drop_column("practice_questions", "correct_indices_json")
    op.drop_constraint("question_type_valid", "practice_questions", type_="check")
    op.create_check_constraint("question_type_valid", "practice_questions", _OLD_Q_TYPE_CHECK)

    op.drop_constraint("unit_number_nonneg", "units", type_="check")
    op.create_check_constraint("unit_number_pos", "units", "unit_number > 0")
