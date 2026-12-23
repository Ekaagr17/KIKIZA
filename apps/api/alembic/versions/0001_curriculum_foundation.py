"""Create approved 9-table curriculum and provenance schema (ADR-0008).

Revision ID: 0001_curriculum_foundation
Revises:
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_curriculum_foundation"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "curriculum_versions",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column(
            "programme_key", sa.Text(), server_default=sa.text("'btech-cse'"), nullable=False
        ),
        sa.Column("version_code", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("is_demo", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_by", sa.Text(), nullable=True),
        sa.Column("review_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'needs_review', 'verified', 'approved', 'superseded')",
            name=op.f("ck_curriculum_versions_status_valid"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_curriculum_versions")),
        sa.UniqueConstraint("programme_key", "version_code", name="uq_cv_programme_version"),
    )
    op.create_index(
        "ix_curriculum_versions_active_approved",
        "curriculum_versions",
        ["programme_key", "is_demo"],
        unique=False,
        postgresql_where=sa.text("status = 'approved'"),
    )

    op.create_table(
        "semesters",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("curriculum_version_id", sa.Uuid(), nullable=False),
        sa.Column("semester_number", sa.Integer(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "semester_number BETWEEN 1 AND 8", name=op.f("ck_semesters_semester_number_range")
        ),
        sa.CheckConstraint("sequence_order >= 0", name=op.f("ck_semesters_sequence_order_nonneg")),
        sa.ForeignKeyConstraint(
            ["curriculum_version_id"],
            ["curriculum_versions.id"],
            name=op.f("fk_semesters_curriculum_version_id_curriculum_versions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_semesters")),
        sa.UniqueConstraint(
            "curriculum_version_id", "semester_number", name="uq_semesters_cv_number"
        ),
        sa.UniqueConstraint(
            "curriculum_version_id", "sequence_order", name="uq_semesters_cv_order"
        ),
    )
    op.create_index(
        op.f("ix_semesters_curriculum_version_id"),
        "semesters",
        ["curriculum_version_id"],
        unique=False,
    )

    op.create_table(
        "subjects",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("semester_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("credits", sa.Numeric(precision=4, scale=1), nullable=True),
        sa.Column("category", sa.Text(), nullable=True),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("is_demo", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'needs_review', 'verified', 'approved', 'superseded')",
            name=op.f("ck_subjects_status_valid"),
        ),
        sa.CheckConstraint("sequence_order >= 0", name=op.f("ck_subjects_sequence_order_nonneg")),
        sa.CheckConstraint(
            "credits IS NULL OR credits >= 0", name=op.f("ck_subjects_credits_nonneg")
        ),
        sa.ForeignKeyConstraint(
            ["semester_id"],
            ["semesters.id"],
            name=op.f("fk_subjects_semester_id_semesters"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_subjects")),
        sa.UniqueConstraint("semester_id", "code", name="uq_subjects_semester_code"),
        sa.UniqueConstraint("semester_id", "sequence_order", name="uq_subjects_semester_order"),
        sa.UniqueConstraint("semester_id", "slug", name="uq_subjects_semester_slug"),
    )
    op.create_index(op.f("ix_subjects_semester_id"), "subjects", ["semester_id"], unique=False)
    op.create_index(
        "ix_subjects_slug_approved",
        "subjects",
        ["slug"],
        unique=False,
        postgresql_where=sa.text("status = 'approved'"),
    )

    op.create_table(
        "units",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("subject_id", sa.Uuid(), nullable=False),
        sa.Column("unit_number", sa.Integer(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.Column("estimated_hours", sa.Numeric(precision=5, scale=1), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("is_demo", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'needs_review', 'verified', 'approved', 'superseded')",
            name=op.f("ck_units_status_valid"),
        ),
        sa.CheckConstraint("unit_number > 0", name=op.f("ck_units_unit_number_pos")),
        sa.CheckConstraint("sequence_order >= 0", name=op.f("ck_units_sequence_order_nonneg")),
        sa.CheckConstraint(
            "estimated_hours IS NULL OR estimated_hours >= 0",
            name=op.f("ck_units_estimated_hours_nonneg"),
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_units_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_units")),
        sa.UniqueConstraint("subject_id", "unit_number", name="uq_units_subject_number"),
        sa.UniqueConstraint("subject_id", "sequence_order", name="uq_units_subject_order"),
    )
    op.create_index(op.f("ix_units_subject_id"), "units", ["subject_id"], unique=False)

    op.create_table(
        "topics",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("unit_id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.Column("estimated_minutes", sa.Integer(), nullable=True),
        sa.Column(
            "difficulty", sa.Text(), server_default=sa.text("'foundational'"), nullable=False
        ),
        sa.Column("canonical_key", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column("is_demo", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'needs_review', 'verified', 'approved', 'superseded')",
            name=op.f("ck_topics_status_valid"),
        ),
        sa.CheckConstraint(
            "difficulty IN ('introductory', 'foundational', 'intermediate', 'advanced')",
            name=op.f("ck_topics_difficulty_valid"),
        ),
        sa.CheckConstraint("sequence_order >= 0", name=op.f("ck_topics_sequence_order_nonneg")),
        sa.CheckConstraint(
            "estimated_minutes IS NULL OR estimated_minutes >= 0",
            name=op.f("ck_topics_estimated_minutes_nonneg"),
        ),
        sa.ForeignKeyConstraint(
            ["unit_id"],
            ["units.id"],
            name=op.f("fk_topics_unit_id_units"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_topics")),
        sa.UniqueConstraint("unit_id", "sequence_order", name="uq_topics_unit_order"),
        sa.UniqueConstraint("unit_id", "slug", name="uq_topics_unit_slug"),
    )
    op.create_index(op.f("ix_topics_canonical_key"), "topics", ["canonical_key"], unique=False)
    op.create_index(
        "ix_topics_slug_approved",
        "topics",
        ["slug"],
        unique=False,
        postgresql_where=sa.text("status = 'approved'"),
    )
    op.create_index(op.f("ix_topics_unit_id"), "topics", ["unit_id"], unique=False)

    op.create_table(
        "topic_prerequisites",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("prerequisite_topic_id", sa.Uuid(), nullable=False),
        sa.Column("relation_type", sa.Text(), server_default=sa.text("'required'"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "topic_id <> prerequisite_topic_id",
            name=op.f("ck_topic_prerequisites_no_self_prerequisite"),
        ),
        sa.CheckConstraint(
            "relation_type IN ('required', 'recommended')",
            name=op.f("ck_topic_prerequisites_relation_type_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["prerequisite_topic_id"],
            ["topics.id"],
            name=op.f("fk_topic_prerequisites_prerequisite_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_topic_prerequisites_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_topic_prerequisites")),
        sa.UniqueConstraint("topic_id", "prerequisite_topic_id", name="uq_topic_prereq_edge"),
    )
    op.create_index(
        op.f("ix_topic_prerequisites_prerequisite_topic_id"),
        "topic_prerequisites",
        ["prerequisite_topic_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_topic_prerequisites_topic_id"),
        "topic_prerequisites",
        ["topic_id"],
        unique=False,
    )

    op.create_table(
        "topic_content_blocks",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("topic_id", sa.Uuid(), nullable=False),
        sa.Column("pillar", sa.Text(), nullable=False),
        sa.Column("content_kind", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("body_markdown", sa.Text(), nullable=True),
        sa.Column(
            "payload_json",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("sequence_order", sa.Integer(), nullable=False),
        sa.Column("origin_kind", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'draft'"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "pillar IN ('learn', 'visualize', 'experiment', 'practice', 'revise')",
            name=op.f("ck_topic_content_blocks_pillar_valid"),
        ),
        sa.CheckConstraint(
            "content_kind IN ("
            "'explanation', 'analogy', 'math', 'example', 'exam_note', "
            "'diagram_spec', 'simulation_ref', 'what_if_scenario', "
            "'mcq', 'predict_step', 'summary', 'flashcards'"
            ")",
            name=op.f("ck_topic_content_blocks_content_kind_valid"),
        ),
        sa.CheckConstraint(
            "origin_kind IN ('authored', 'demo', 'ai_draft')",
            name=op.f("ck_topic_content_blocks_origin_kind_valid"),
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'reviewed', 'published')",
            name=op.f("ck_topic_content_blocks_status_valid"),
        ),
        sa.CheckConstraint(
            "sequence_order >= 0", name=op.f("ck_topic_content_blocks_sequence_order_nonneg")
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_topic_content_blocks_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_topic_content_blocks")),
        sa.UniqueConstraint(
            "topic_id", "pillar", "sequence_order", name="uq_content_blocks_topic_pillar_order"
        ),
    )
    op.create_index(
        op.f("ix_topic_content_blocks_topic_id"),
        "topic_content_blocks",
        ["topic_id"],
        unique=False,
    )
    op.create_index(
        "ix_content_blocks_student_visible",
        "topic_content_blocks",
        ["topic_id", "pillar", "sequence_order"],
        unique=False,
        postgresql_where=sa.text("status = 'published' AND origin_kind <> 'ai_draft'"),
    )

    op.create_table(
        "curriculum_sources",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("source_type", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("document_code", sa.Text(), nullable=True),
        sa.Column("edition_label", sa.Text(), nullable=True),
        sa.Column("file_sha256", sa.Text(), nullable=True),
        sa.Column("license_classification", sa.Text(), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "source_type IN ("
            "'official_handbook', 'syllabus_pdf', 'faculty_authored', 'public_open', 'demo_synthetic'"
            ")",
            name=op.f("ck_curriculum_sources_source_type_valid"),
        ),
        sa.CheckConstraint(
            "license_classification IN ("
            "'restricted_internal', 'institution_licensed', 'public_open', 'demo_synthetic'"
            ")",
            name=op.f("ck_curriculum_sources_license_classification_valid"),
        ),
        sa.CheckConstraint(
            "file_sha256 IS NULL OR file_sha256 ~ '^[0-9a-f]{64}$'",
            name=op.f("ck_curriculum_sources_file_sha256_hex64"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_curriculum_sources")),
    )

    op.create_table(
        "curriculum_source_refs",
        sa.Column("id", sa.Uuid(), server_default=sa.text("uuidv7()"), nullable=False),
        sa.Column("source_id", sa.Uuid(), nullable=False),
        sa.Column("curriculum_version_id", sa.Uuid(), nullable=True),
        sa.Column("subject_id", sa.Uuid(), nullable=True),
        sa.Column("unit_id", sa.Uuid(), nullable=True),
        sa.Column("topic_id", sa.Uuid(), nullable=True),
        sa.Column("page_range", sa.Text(), nullable=True),
        sa.Column("section_ref", sa.Text(), nullable=True),
        sa.Column("import_method", sa.Text(), nullable=False),
        sa.Column(
            "verification_status", sa.Text(), server_default=sa.text("'unverified'"), nullable=False
        ),
        sa.Column("reviewed_by", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "import_method IN ('manual_entry', 'pdf_assisted', 'seed_demo', 'migrated')",
            name=op.f("ck_curriculum_source_refs_import_method_valid"),
        ),
        sa.CheckConstraint(
            "verification_status IN ('unverified', 'verified', 'disputed')",
            name=op.f("ck_curriculum_source_refs_verification_status_valid"),
        ),
        sa.CheckConstraint(
            "num_nonnulls(curriculum_version_id, subject_id, unit_id, topic_id) = 1",
            name=op.f("ck_curriculum_source_refs_exactly_one_target"),
        ),
        sa.ForeignKeyConstraint(
            ["curriculum_version_id"],
            ["curriculum_versions.id"],
            name=op.f("fk_curriculum_source_refs_curriculum_version_id_curriculum_versions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["source_id"],
            ["curriculum_sources.id"],
            name=op.f("fk_curriculum_source_refs_source_id_curriculum_sources"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_curriculum_source_refs_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_curriculum_source_refs_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["unit_id"],
            ["units.id"],
            name=op.f("fk_curriculum_source_refs_unit_id_units"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_curriculum_source_refs")),
    )
    op.create_index(
        op.f("ix_curriculum_source_refs_curriculum_version_id"),
        "curriculum_source_refs",
        ["curriculum_version_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_curriculum_source_refs_source_id"),
        "curriculum_source_refs",
        ["source_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_curriculum_source_refs_subject_id"),
        "curriculum_source_refs",
        ["subject_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_curriculum_source_refs_topic_id"),
        "curriculum_source_refs",
        ["topic_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_curriculum_source_refs_unit_id"),
        "curriculum_source_refs",
        ["unit_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_curriculum_source_refs_unit_id"), table_name="curriculum_source_refs")
    op.drop_index(op.f("ix_curriculum_source_refs_topic_id"), table_name="curriculum_source_refs")
    op.drop_index(op.f("ix_curriculum_source_refs_subject_id"), table_name="curriculum_source_refs")
    op.drop_index(op.f("ix_curriculum_source_refs_source_id"), table_name="curriculum_source_refs")
    op.drop_index(
        op.f("ix_curriculum_source_refs_curriculum_version_id"),
        table_name="curriculum_source_refs",
    )
    op.drop_table("curriculum_source_refs")
    op.drop_table("curriculum_sources")
    op.drop_index("ix_content_blocks_student_visible", table_name="topic_content_blocks")
    op.drop_index(op.f("ix_topic_content_blocks_topic_id"), table_name="topic_content_blocks")
    op.drop_table("topic_content_blocks")
    op.drop_index(op.f("ix_topic_prerequisites_topic_id"), table_name="topic_prerequisites")
    op.drop_index(
        op.f("ix_topic_prerequisites_prerequisite_topic_id"),
        table_name="topic_prerequisites",
    )
    op.drop_table("topic_prerequisites")
    op.drop_index(op.f("ix_topics_unit_id"), table_name="topics")
    op.drop_index("ix_topics_slug_approved", table_name="topics")
    op.drop_index(op.f("ix_topics_canonical_key"), table_name="topics")
    op.drop_table("topics")
    op.drop_index(op.f("ix_units_subject_id"), table_name="units")
    op.drop_table("units")
    op.drop_index("ix_subjects_slug_approved", table_name="subjects")
    op.drop_index(op.f("ix_subjects_semester_id"), table_name="subjects")
    op.drop_table("subjects")
    op.drop_index(op.f("ix_semesters_curriculum_version_id"), table_name="semesters")
    op.drop_table("semesters")
    op.drop_index("ix_curriculum_versions_active_approved", table_name="curriculum_versions")
    op.drop_table("curriculum_versions")
