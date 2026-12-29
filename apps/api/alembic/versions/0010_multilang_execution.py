"""PRAXIS LIVE multi-language support: allow python, c, and java in execution tables.

Revision ID: 0010_multilang_execution
Revises: 0009_v6_1_question_grading
Create Date: 2026-12-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0010_multilang_execution"
down_revision: str | None = "0009_v6_1_question_grading"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_OLD_LANG_CHECK = "language IN ('python')"
_NEW_LANG_CHECK = "language IN ('python', 'c', 'java')"


def upgrade() -> None:
    op.drop_constraint("lang_valid", "coding_exercises", type_="check")
    op.create_check_constraint("lang_valid", "coding_exercises", _NEW_LANG_CHECK)

    op.drop_constraint("lang_valid", "execution_jobs", type_="check")
    op.create_check_constraint("lang_valid", "execution_jobs", _NEW_LANG_CHECK)


def downgrade() -> None:
    op.drop_constraint("lang_valid", "execution_jobs", type_="check")
    op.create_check_constraint("lang_valid", "execution_jobs", _OLD_LANG_CHECK)

    op.drop_constraint("lang_valid", "coding_exercises", type_="check")
    op.create_check_constraint("lang_valid", "coding_exercises", _OLD_LANG_CHECK)
