"""Student workspace tools: bookmarks, personal notes, and content issue reports.

Revision ID: 0007_student_workspace_tools
Revises: 0006_auth_lifecycle
Create Date: 2026-12-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_student_workspace_tools"
down_revision: str | None = "0006_auth_lifecycle"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "student_bookmarks",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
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
            name=op.f("fk_student_bookmarks_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_student_bookmarks_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_student_bookmarks")),
        sa.UniqueConstraint("user_id", "topic_id", name="uq_student_bookmarks_user_topic"),
    )
    op.create_index(
        op.f("ix_student_bookmarks_topic_id"),
        "student_bookmarks",
        ["topic_id"],
        unique=False,
    )

    op.create_table(
        "student_notes",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("body_markdown", sa.Text(), nullable=False),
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
        sa.CheckConstraint("char_length(body_markdown) <= 10000", name="body_length_max"),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_student_notes_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_student_notes_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_student_notes")),
        sa.UniqueConstraint("user_id", "topic_id", name="uq_student_notes_user_topic"),
    )
    op.create_index(
        op.f("ix_student_notes_topic_id"),
        "student_notes",
        ["topic_id"],
        unique=False,
    )

    op.create_table(
        "content_issue_reports",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column(
            "status",
            sa.Text(),
            server_default=sa.text("'open'"),
            nullable=False,
        ),
        sa.Column("reviewer_note", sa.Text(), nullable=True),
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
            "category IN ('typo', 'incorrect_explanation', 'broken_example', 'missing_content', 'other')",
            name="category_valid",
        ),
        sa.CheckConstraint(
            "char_length(description) BETWEEN 10 AND 2000",
            name="description_length_valid",
        ),
        sa.CheckConstraint(
            "status IN ('open', 'reviewed', 'resolved', 'dismissed')",
            name="status_valid",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_content_issue_reports_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_content_issue_reports_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_content_issue_reports")),
    )
    op.create_index(
        op.f("ix_content_issue_reports_topic_id"),
        "content_issue_reports",
        ["topic_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_content_issue_reports_user_id"),
        "content_issue_reports",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_content_issue_reports_status_created",
        "content_issue_reports",
        ["status", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_content_issue_reports_status_created", table_name="content_issue_reports")
    op.drop_index(op.f("ix_content_issue_reports_user_id"), table_name="content_issue_reports")
    op.drop_index(op.f("ix_content_issue_reports_topic_id"), table_name="content_issue_reports")
    op.drop_table("content_issue_reports")
    op.drop_index(op.f("ix_student_notes_topic_id"), table_name="student_notes")
    op.drop_table("student_notes")
    op.drop_index(op.f("ix_student_bookmarks_topic_id"), table_name="student_bookmarks")
    op.drop_table("student_bookmarks")
