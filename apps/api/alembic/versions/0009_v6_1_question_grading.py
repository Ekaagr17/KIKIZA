"""PRAXIS v6.1: persist multi-select and numerical submissions on question_attempts.

Revision ID: 0009_v6_1_question_grading
Revises: 0008_v6_platform_integration
Create Date: 2026-12-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0009_v6_1_question_grading"
down_revision: str | None = "0008_v6_platform_integration"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "question_attempts",
        sa.Column("selected_indices_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "question_attempts",
        sa.Column("submitted_numerical", sa.Numeric(18, 6), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("question_attempts", "submitted_numerical")
    op.drop_column("question_attempts", "selected_indices_json")
