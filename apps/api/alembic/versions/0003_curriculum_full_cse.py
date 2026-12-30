"""Extend curriculum foundation for full 8-semester B.Tech CSE structure & review audit.

Adds:
- subjects.subject_kind (core, lab, elective, project, seminar, mandatory_non_credit)
- topics.parent_topic_id (subtopic hierarchy, no self-parent) + topics.topic_archetype
- Partial unique topic ordering indexes (root topics vs. subtopics under parent)
- subject_prerequisites table (course-level dependency DAG)
- curriculum_review_events table (status transition audit log)
- Widened topic_content_blocks (kikiza_live, assess + new content kinds)
- Widened practice_questions.question_type (predict_output, debug_python, coding_python)

Revision ID: 0003_curriculum_full_cse
Revises: 0002_auth_and_student_progress
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_curriculum_full_cse"
down_revision: str | None = "0002_auth_and_student_progress"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_OLD_PILLAR_CHECK = "pillar IN ('learn', 'visualize', 'experiment', 'practice', 'revise')"
_NEW_PILLAR_CHECK = (
    "pillar IN ('learn', 'visualize', 'experiment', 'kikiza_live', 'practice', 'assess', 'revise')"
)
_OLD_CONTENT_KIND_CHECK = (
    "content_kind IN ("
    "'explanation', 'analogy', 'math', 'example', 'exam_note', "
    "'diagram_spec', 'simulation_ref', 'what_if_scenario', "
    "'mcq', 'predict_step', 'summary', 'flashcards'"
    ")"
)
_NEW_CONTENT_KIND_CHECK = (
    "content_kind IN ("
    "'explanation', 'analogy', 'math', 'example', 'exam_note', "
    "'diagram_spec', 'simulation_ref', 'what_if_scenario', 'code_lab_ref', "
    "'worked_derivation', 'architecture_diagram', 'checklist', 'rubric_note', 'cheat_sheet', "
    "'mcq', 'predict_step', 'summary', 'flashcards'"
    ")"
)
_OLD_QUESTION_TYPE_CHECK = "question_type IN ('mcq')"
_NEW_QUESTION_TYPE_CHECK = (
    "question_type IN ('mcq', 'predict_output', 'debug_python', 'coding_python')"
)


def upgrade() -> None:
    # 1. subjects.subject_kind
    op.add_column(
        "subjects",
        sa.Column(
            "subject_kind",
            sa.Text(),
            server_default=sa.text("'core'"),
            nullable=False,
        ),
    )
    op.create_check_constraint(
        op.f("ck_subjects_subject_kind_valid"),
        "subjects",
        "subject_kind IN ('core', 'lab', 'elective', 'project', 'seminar', 'mandatory_non_credit')",
    )

    # 2. topics.parent_topic_id + topics.topic_archetype + partial unique order indexes
    op.add_column("topics", sa.Column("parent_topic_id", sa.Uuid(), nullable=True))
    op.add_column(
        "topics",
        sa.Column(
            "topic_archetype",
            sa.Text(),
            server_default=sa.text("'concept_theory'"),
            nullable=False,
        ),
    )
    op.create_foreign_key(
        op.f("fk_topics_parent_topic_id_topics"),
        "topics",
        "topics",
        ["parent_topic_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index(op.f("ix_topics_parent_topic_id"), "topics", ["parent_topic_id"], unique=False)
    op.create_check_constraint(
        op.f("ck_topics_no_self_parent"),
        "topics",
        "parent_topic_id IS NULL OR parent_topic_id <> id",
    )
    op.create_check_constraint(
        op.f("ck_topics_archetype_valid"),
        "topics",
        "topic_archetype IN ("
        "'concept_theory', 'algorithm_code', 'math_derivation', "
        "'systems_hardware', 'lab_practical', 'elective_survey'"
        ")",
    )
    op.drop_constraint("uq_topics_unit_order", "topics", type_="unique")
    op.create_index(
        "uq_topics_unit_root_order",
        "topics",
        ["unit_id", "sequence_order"],
        unique=True,
        postgresql_where=sa.text("parent_topic_id IS NULL"),
    )
    op.create_index(
        "uq_topics_parent_child_order",
        "topics",
        ["parent_topic_id", "sequence_order"],
        unique=True,
        postgresql_where=sa.text("parent_topic_id IS NOT NULL"),
    )

    # 3. subject_prerequisites
    op.create_table(
        "subject_prerequisites",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("subject_id", sa.Uuid(), nullable=False),
        sa.Column("prerequisite_subject_id", sa.Uuid(), nullable=False),
        sa.Column(
            "relation_type",
            sa.Text(),
            server_default=sa.text("'required'"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_subject_prerequisites_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["prerequisite_subject_id"],
            ["subjects.id"],
            name=op.f("fk_subject_prerequisites_prerequisite_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_subject_prerequisites")),
        sa.UniqueConstraint("subject_id", "prerequisite_subject_id", name="uq_subject_prereq_edge"),
        sa.CheckConstraint(
            "subject_id <> prerequisite_subject_id",
            name=op.f("ck_subject_prerequisites_no_self_prerequisite"),
        ),
        sa.CheckConstraint(
            "relation_type IN ('required', 'recommended')",
            name=op.f("ck_subject_prerequisites_relation_type_valid"),
        ),
    )
    op.create_index(
        op.f("ix_subject_prerequisites_subject_id"),
        "subject_prerequisites",
        ["subject_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_subject_prerequisites_prerequisite_subject_id"),
        "subject_prerequisites",
        ["prerequisite_subject_id"],
        unique=False,
    )

    # 4. curriculum_review_events
    op.create_table(
        "curriculum_review_events",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("curriculum_version_id", sa.Uuid(), nullable=True),
        sa.Column("subject_id", sa.Uuid(), nullable=True),
        sa.Column("topic_id", sa.Uuid(), nullable=True),
        sa.Column("from_status", sa.Text(), nullable=True),
        sa.Column("to_status", sa.Text(), nullable=False),
        sa.Column("reviewer_label", sa.Text(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["curriculum_version_id"],
            ["curriculum_versions.id"],
            name=op.f("fk_curriculum_review_events_curriculum_version_id_curriculum_versions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_curriculum_review_events_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_curriculum_review_events_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_curriculum_review_events")),
        sa.CheckConstraint(
            "num_nonnulls(curriculum_version_id, subject_id, topic_id) = 1",
            name=op.f("ck_curriculum_review_events_exactly_one_target"),
        ),
        sa.CheckConstraint(
            "from_status IS NULL OR from_status IN ("
            "'draft', 'needs_review', 'verified', 'approved', 'superseded'"
            ")",
            name=op.f("ck_curriculum_review_events_from_status_valid"),
        ),
        sa.CheckConstraint(
            "to_status IN ('draft', 'needs_review', 'verified', 'approved', 'superseded')",
            name=op.f("ck_curriculum_review_events_to_status_valid"),
        ),
    )
    op.create_index(
        op.f("ix_curriculum_review_events_curriculum_version_id"),
        "curriculum_review_events",
        ["curriculum_version_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_curriculum_review_events_subject_id"),
        "curriculum_review_events",
        ["subject_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_curriculum_review_events_topic_id"),
        "curriculum_review_events",
        ["topic_id"],
        unique=False,
    )

    # 5. Widen topic_content_blocks pillar & content_kind CHECKs
    op.drop_constraint(
        op.f("ck_topic_content_blocks_pillar_valid"),
        "topic_content_blocks",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_topic_content_blocks_pillar_valid"),
        "topic_content_blocks",
        _NEW_PILLAR_CHECK,
    )
    op.drop_constraint(
        op.f("ck_topic_content_blocks_content_kind_valid"),
        "topic_content_blocks",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_topic_content_blocks_content_kind_valid"),
        "topic_content_blocks",
        _NEW_CONTENT_KIND_CHECK,
    )

    # 6. Widen practice_questions.question_type CHECK
    op.drop_constraint(
        op.f("ck_practice_questions_question_type_valid"),
        "practice_questions",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_practice_questions_question_type_valid"),
        "practice_questions",
        _NEW_QUESTION_TYPE_CHECK,
    )


def downgrade() -> None:
    # Remove rows incompatible with 0002 CHECKs before restoring constraints (dev/CI downgrade).
    op.execute("DELETE FROM practice_questions WHERE question_type NOT IN ('mcq')")
    op.drop_constraint(
        op.f("ck_practice_questions_question_type_valid"),
        "practice_questions",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_practice_questions_question_type_valid"),
        "practice_questions",
        _OLD_QUESTION_TYPE_CHECK,
    )

    op.execute(
        "DELETE FROM topic_content_blocks "
        "WHERE pillar NOT IN ('learn', 'visualize', 'experiment', 'practice', 'revise') "
        "OR content_kind NOT IN ("
        "'explanation', 'analogy', 'math', 'example', 'exam_note', "
        "'diagram_spec', 'simulation_ref', 'what_if_scenario', "
        "'mcq', 'predict_step', 'summary', 'flashcards'"
        ")"
    )
    op.drop_constraint(
        op.f("ck_topic_content_blocks_content_kind_valid"),
        "topic_content_blocks",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_topic_content_blocks_content_kind_valid"),
        "topic_content_blocks",
        _OLD_CONTENT_KIND_CHECK,
    )
    op.drop_constraint(
        op.f("ck_topic_content_blocks_pillar_valid"),
        "topic_content_blocks",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_topic_content_blocks_pillar_valid"),
        "topic_content_blocks",
        _OLD_PILLAR_CHECK,
    )

    op.drop_index(
        op.f("ix_curriculum_review_events_topic_id"), table_name="curriculum_review_events"
    )
    op.drop_index(
        op.f("ix_curriculum_review_events_subject_id"), table_name="curriculum_review_events"
    )
    op.drop_index(
        op.f("ix_curriculum_review_events_curriculum_version_id"),
        table_name="curriculum_review_events",
    )
    op.drop_table("curriculum_review_events")

    op.drop_index(
        op.f("ix_subject_prerequisites_prerequisite_subject_id"),
        table_name="subject_prerequisites",
    )
    op.drop_index(op.f("ix_subject_prerequisites_subject_id"), table_name="subject_prerequisites")
    op.drop_table("subject_prerequisites")

    # Remove subtopics before restoring flat unique (unit_id, sequence_order) constraint.
    op.execute("DELETE FROM topics WHERE parent_topic_id IS NOT NULL")
    op.drop_index("uq_topics_parent_child_order", table_name="topics")
    op.drop_index("uq_topics_unit_root_order", table_name="topics")
    op.create_unique_constraint("uq_topics_unit_order", "topics", ["unit_id", "sequence_order"])

    op.drop_constraint(op.f("ck_topics_archetype_valid"), "topics", type_="check")
    op.drop_constraint(op.f("ck_topics_no_self_parent"), "topics", type_="check")
    op.drop_index(op.f("ix_topics_parent_topic_id"), table_name="topics")
    op.drop_constraint(op.f("fk_topics_parent_topic_id_topics"), "topics", type_="foreignkey")
    op.drop_column("topics", "topic_archetype")
    op.drop_column("topics", "parent_topic_id")

    op.drop_constraint(op.f("ck_subjects_subject_kind_valid"), "subjects", type_="check")
    op.drop_column("subjects", "subject_kind")
