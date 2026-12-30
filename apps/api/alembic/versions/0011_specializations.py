"""Add specializations catalog, subjects.subject_track_type, and subject_specializations join.

Revision ID: 0011_specializations
Revises: 0010_multilang_execution
Create Date: 2026-12-30
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011_specializations"
down_revision: str | None = "0010_multilang_execution"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "specializations",
        sa.Column(
            "id",
            sa.UUID(),
            server_default=sa.text("uuidv7()"),
            nullable=False,
        ),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("short_name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "starts_at_semester",
            sa.Integer(),
            server_default=sa.text("3"),
            nullable=False,
        ),
        sa.Column(
            "sort_order",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default=sa.text("true"),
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
        sa.CheckConstraint(
            "starts_at_semester BETWEEN 1 AND 8",
            name=op.f("ck_specializations_starts_sem_range"),
        ),
        sa.CheckConstraint(
            "sort_order >= 0",
            name=op.f("ck_specializations_sort_order_nonneg"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_specializations")),
        sa.UniqueConstraint("slug", name="uq_specializations_slug"),
        sa.UniqueConstraint("code", name="uq_specializations_code"),
    )

    op.add_column(
        "subjects",
        sa.Column(
            "subject_track_type",
            sa.Text(),
            server_default=sa.text("'core'"),
            nullable=False,
        ),
    )
    op.create_check_constraint(
        "track_type_valid",
        "subjects",
        "subject_track_type IN ('core', 'specialization')",
    )
    op.create_index(
        "ix_subjects_track_type",
        "subjects",
        ["subject_track_type"],
        unique=False,
    )

    op.create_table(
        "subject_specializations",
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("specialization_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_subject_specializations_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["specialization_id"],
            ["specializations.id"],
            name=op.f("fk_subject_specializations_specialization_id_specializations"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "subject_id",
            "specialization_id",
            name=op.f("pk_subject_specializations"),
        ),
    )
    op.create_index(
        "ix_subject_specializations_specialization_id",
        "subject_specializations",
        ["specialization_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_subject_specializations_specialization_id",
        table_name="subject_specializations",
    )
    op.drop_table("subject_specializations")
    op.drop_index("ix_subjects_track_type", table_name="subjects")
    op.drop_constraint("track_type_valid", "subjects", type_="check")
    op.drop_column("subjects", "subject_track_type")
    op.drop_table("specializations")
