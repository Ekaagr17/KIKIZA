"""Ensure idempotent performance indexes exist on hot lookup columns.

Revision ID: 0012_perf_indexes
Revises: 0011_specializations
Create Date: 2026-12-30
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0012_perf_indexes"
down_revision: str | None = "0011_specializations"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE INDEX IF NOT EXISTS ix_subjects_semester_id ON subjects (semester_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_subjects_slug ON subjects (slug)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_units_subject_id ON units (subject_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_topics_unit_id ON topics (unit_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_topics_slug ON topics (slug)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_practice_questions_topic_id ON practice_questions (topic_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_question_attempts_user_submitted "
        "ON question_attempts (user_id, submitted_at DESC)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_topics_slug")
    op.execute("DROP INDEX IF EXISTS ix_subjects_slug")
