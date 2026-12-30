"""SQLAlchemy 2.x models for the approved 9-table curriculum & provenance schema.

Uses PostgreSQL 18 native ``uuidv7()`` primary keys, ``TEXT + CHECK`` enums, and
explicit constraint names to match ``kikiza_api.db.base.NAMING_CONVENTION``.
No PDF bytes, raw restricted handbook prose, or user/auth tables live here.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from kikiza_api.db.base import Base

_CURRICULUM_STATUS_CHECK = (
    "status IN ('draft', 'needs_review', 'verified', 'approved', 'superseded')"
)
_BLOCK_PILLAR_CHECK = (
    "pillar IN ('learn', 'visualize', 'experiment', 'kikiza_live', 'practice', 'assess', 'revise')"
)
_BLOCK_KIND_CHECK = (
    "content_kind IN ("
    "'explanation', 'analogy', 'math', 'example', 'exam_note', "
    "'diagram_spec', 'simulation_ref', 'what_if_scenario', 'code_lab_ref', "
    "'worked_derivation', 'architecture_diagram', 'checklist', 'rubric_note', 'cheat_sheet', "
    "'mcq', 'predict_step', 'summary', 'flashcards'"
    ")"
)
_SUBJECT_KIND_CHECK = (
    "subject_kind IN ('core', 'lab', 'elective', 'project', 'seminar', 'mandatory_non_credit')"
)
_SUBJECT_TRACK_TYPE_CHECK = "subject_track_type IN ('core', 'specialization')"
_TOPIC_ARCHETYPE_CHECK = (
    "topic_archetype IN ("
    "'concept_theory', 'algorithm_code', 'math_derivation', "
    "'systems_hardware', 'lab_practical', 'elective_survey'"
    ")"
)
_BLOCK_ORIGIN_CHECK = "origin_kind IN ('authored', 'demo', 'ai_draft')"
_BLOCK_STATUS_CHECK = "status IN ('draft', 'reviewed', 'published')"
_DIFFICULTY_CHECK = "difficulty IN ('introductory', 'foundational', 'intermediate', 'advanced')"
_PREREQ_TYPE_CHECK = "relation_type IN ('required', 'recommended')"
_SOURCE_TYPE_CHECK = (
    "source_type IN ("
    "'official_handbook', 'syllabus_pdf', 'faculty_authored', 'public_open', 'demo_synthetic'"
    ")"
)
_LICENSE_CHECK = (
    "license_classification IN ("
    "'restricted_internal', 'institution_licensed', 'public_open', 'demo_synthetic'"
    ")"
)
_IMPORT_METHOD_CHECK = "import_method IN ('manual_entry', 'pdf_assisted', 'seed_demo', 'migrated')"
_VERIFICATION_CHECK = "verification_status IN ('unverified', 'verified', 'disputed')"


class TimestampMixin:
    """UTC timezone-aware audit timestamps."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class CurriculumVersion(TimestampMixin, Base):
    __tablename__ = "curriculum_versions"
    __table_args__ = (
        UniqueConstraint("programme_key", "version_code", name="uq_cv_programme_version"),
        CheckConstraint(_CURRICULUM_STATUS_CHECK, name="status_valid"),
        Index(
            "ix_curriculum_versions_active_approved",
            "programme_key",
            "is_demo",
            postgresql_where=text("status = 'approved'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    programme_key: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'btech-cse'")
    )
    version_code: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reviewed_by: Mapped[str | None] = mapped_column(Text)
    review_note: Mapped[str | None] = mapped_column(Text)

    semesters: Mapped[list[Semester]] = relationship(
        back_populates="curriculum_version",
        order_by="Semester.sequence_order",
        cascade="all, delete-orphan",
    )


class Semester(TimestampMixin, Base):
    __tablename__ = "semesters"
    __table_args__ = (
        UniqueConstraint("curriculum_version_id", "semester_number", name="uq_semesters_cv_number"),
        UniqueConstraint("curriculum_version_id", "sequence_order", name="uq_semesters_cv_order"),
        CheckConstraint("semester_number BETWEEN 1 AND 8", name="semester_number_range"),
        CheckConstraint("sequence_order >= 0", name="sequence_order_nonneg"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    curriculum_version_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("curriculum_versions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    semester_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text)
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)

    curriculum_version: Mapped[CurriculumVersion] = relationship(back_populates="semesters")
    subjects: Mapped[list[Subject]] = relationship(
        back_populates="semester",
        order_by="Subject.sequence_order",
        cascade="all, delete-orphan",
    )


class Subject(TimestampMixin, Base):
    __tablename__ = "subjects"
    __table_args__ = (
        UniqueConstraint("semester_id", "slug", name="uq_subjects_semester_slug"),
        UniqueConstraint("semester_id", "code", name="uq_subjects_semester_code"),
        UniqueConstraint("semester_id", "sequence_order", name="uq_subjects_semester_order"),
        CheckConstraint(_CURRICULUM_STATUS_CHECK, name="status_valid"),
        CheckConstraint(_SUBJECT_KIND_CHECK, name="subject_kind_valid"),
        CheckConstraint(_SUBJECT_TRACK_TYPE_CHECK, name="track_type_valid"),
        CheckConstraint("sequence_order >= 0", name="sequence_order_nonneg"),
        CheckConstraint("credits IS NULL OR credits >= 0", name="credits_nonneg"),
        Index(
            "ix_subjects_slug_approved",
            "slug",
            postgresql_where=text("status = 'approved'"),
        ),
        Index("ix_subjects_track_type", "subject_track_type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    semester_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("semesters.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code: Mapped[str] = mapped_column(Text, nullable=False)
    slug: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text)
    credits: Mapped[float | None] = mapped_column(Numeric(4, 1))
    category: Mapped[str | None] = mapped_column(Text)
    subject_kind: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'core'"))
    subject_track_type: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'core'")
    )
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))

    semester: Mapped[Semester] = relationship(back_populates="subjects")
    units: Mapped[list[Unit]] = relationship(
        back_populates="subject",
        order_by="Unit.sequence_order",
        cascade="all, delete-orphan",
    )


class Unit(TimestampMixin, Base):
    __tablename__ = "units"
    __table_args__ = (
        UniqueConstraint("subject_id", "unit_number", name="uq_units_subject_number"),
        UniqueConstraint("subject_id", "sequence_order", name="uq_units_subject_order"),
        CheckConstraint(_CURRICULUM_STATUS_CHECK, name="status_valid"),
        CheckConstraint("unit_number >= 0", name="unit_number_nonneg"),
        CheckConstraint("sequence_order >= 0", name="sequence_order_nonneg"),
        CheckConstraint(
            "estimated_hours IS NULL OR estimated_hours >= 0", name="estimated_hours_nonneg"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    unit_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text)
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_hours: Mapped[float | None] = mapped_column(Numeric(5, 1))
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))

    subject: Mapped[Subject] = relationship(back_populates="units")
    topics: Mapped[list[Topic]] = relationship(
        back_populates="unit",
        order_by="Topic.sequence_order",
        cascade="all, delete-orphan",
    )


class Topic(TimestampMixin, Base):
    __tablename__ = "topics"
    __table_args__ = (
        UniqueConstraint("unit_id", "slug", name="uq_topics_unit_slug"),
        CheckConstraint(_CURRICULUM_STATUS_CHECK, name="status_valid"),
        CheckConstraint(_DIFFICULTY_CHECK, name="difficulty_valid"),
        CheckConstraint(_TOPIC_ARCHETYPE_CHECK, name="archetype_valid"),
        CheckConstraint("parent_topic_id IS NULL OR parent_topic_id <> id", name="no_self_parent"),
        CheckConstraint("sequence_order >= 0", name="sequence_order_nonneg"),
        CheckConstraint(
            "estimated_minutes IS NULL OR estimated_minutes >= 0",
            name="estimated_minutes_nonneg",
        ),
        Index(
            "uq_topics_unit_root_order",
            "unit_id",
            "sequence_order",
            unique=True,
            postgresql_where=text("parent_topic_id IS NULL"),
        ),
        Index(
            "uq_topics_parent_child_order",
            "parent_topic_id",
            "sequence_order",
            unique=True,
            postgresql_where=text("parent_topic_id IS NOT NULL"),
        ),
        Index(
            "ix_topics_slug_approved",
            "slug",
            postgresql_where=text("status = 'approved'"),
        ),
        Index("ix_topics_canonical_key", "canonical_key"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    unit_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("units.id", ondelete="CASCADE"), nullable=False, index=True
    )
    parent_topic_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), index=True
    )
    slug: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text)
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_minutes: Mapped[int | None] = mapped_column(Integer)
    difficulty: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'foundational'")
    )
    topic_archetype: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'concept_theory'")
    )
    canonical_key: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))
    is_demo: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))

    unit: Mapped[Unit] = relationship(back_populates="topics")
    content_blocks: Mapped[list[TopicContentBlock]] = relationship(
        back_populates="topic",
        order_by="TopicContentBlock.sequence_order",
        cascade="all, delete-orphan",
    )


class TopicPrerequisite(Base):
    __tablename__ = "topic_prerequisites"
    __table_args__ = (
        UniqueConstraint("topic_id", "prerequisite_topic_id", name="uq_topic_prereq_edge"),
        CheckConstraint("topic_id <> prerequisite_topic_id", name="no_self_prerequisite"),
        CheckConstraint(_PREREQ_TYPE_CHECK, name="relation_type_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    prerequisite_topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    relation_type: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'required'")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class TopicContentBlock(TimestampMixin, Base):
    """Learning content strictly separated from official syllabus hierarchy."""

    __tablename__ = "topic_content_blocks"
    __table_args__ = (
        UniqueConstraint(
            "topic_id", "pillar", "sequence_order", name="uq_content_blocks_topic_pillar_order"
        ),
        CheckConstraint(_BLOCK_PILLAR_CHECK, name="pillar_valid"),
        CheckConstraint(_BLOCK_KIND_CHECK, name="content_kind_valid"),
        CheckConstraint(_BLOCK_ORIGIN_CHECK, name="origin_kind_valid"),
        CheckConstraint(_BLOCK_STATUS_CHECK, name="status_valid"),
        CheckConstraint("sequence_order >= 0", name="sequence_order_nonneg"),
        Index(
            "ix_content_blocks_student_visible",
            "topic_id",
            "pillar",
            "sequence_order",
            postgresql_where=text("status = 'published' AND origin_kind <> 'ai_draft'"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    topic_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True
    )
    pillar: Mapped[str] = mapped_column(Text, nullable=False)
    content_kind: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    body_markdown: Mapped[str | None] = mapped_column(Text)
    payload_json: Mapped[dict[str, object]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    sequence_order: Mapped[int] = mapped_column(Integer, nullable=False)
    origin_kind: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'draft'"))

    topic: Mapped[Topic] = relationship(back_populates="content_blocks")


class CurriculumSource(TimestampMixin, Base):
    """Metadata-only provenance record (never stores restricted PDFs or verbatim dumps)."""

    __tablename__ = "curriculum_sources"
    __table_args__ = (
        CheckConstraint(_SOURCE_TYPE_CHECK, name="source_type_valid"),
        CheckConstraint(_LICENSE_CHECK, name="license_classification_valid"),
        CheckConstraint(
            "file_sha256 IS NULL OR file_sha256 ~ '^[0-9a-f]{64}$'",
            name="file_sha256_hex64",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    source_type: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    document_code: Mapped[str | None] = mapped_column(Text)
    edition_label: Mapped[str | None] = mapped_column(Text)
    file_sha256: Mapped[str | None] = mapped_column(Text)
    license_classification: Mapped[str] = mapped_column(Text, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)


class CurriculumSourceRef(Base):
    """Exact typed FK provenance reference (no orphan polymorphic IDs)."""

    __tablename__ = "curriculum_source_refs"
    __table_args__ = (
        CheckConstraint(_IMPORT_METHOD_CHECK, name="import_method_valid"),
        CheckConstraint(_VERIFICATION_CHECK, name="verification_status_valid"),
        CheckConstraint(
            "num_nonnulls(curriculum_version_id, subject_id, unit_id, topic_id) = 1",
            name="exactly_one_target",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    source_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("curriculum_sources.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    curriculum_version_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("curriculum_versions.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), index=True
    )
    unit_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("units.id", ondelete="CASCADE"), index=True
    )
    topic_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), index=True
    )
    page_range: Mapped[str | None] = mapped_column(Text)
    section_ref: Mapped[str | None] = mapped_column(Text)
    import_method: Mapped[str] = mapped_column(Text, nullable=False)
    verification_status: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'unverified'")
    )
    reviewed_by: Mapped[str | None] = mapped_column(Text)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class SubjectPrerequisite(Base):
    """Course-level dependency DAG edge between two subjects."""

    __tablename__ = "subject_prerequisites"
    __table_args__ = (
        UniqueConstraint("subject_id", "prerequisite_subject_id", name="uq_subject_prereq_edge"),
        CheckConstraint("subject_id <> prerequisite_subject_id", name="no_self_prerequisite"),
        CheckConstraint(_PREREQ_TYPE_CHECK, name="relation_type_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    prerequisite_subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    relation_type: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'required'")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class CurriculumReviewEvent(Base):
    """Append-only audit trail for curriculum status transitions."""

    __tablename__ = "curriculum_review_events"
    __table_args__ = (
        CheckConstraint(
            "num_nonnulls(curriculum_version_id, subject_id, topic_id) = 1",
            name="exactly_one_target",
        ),
        CheckConstraint(
            "from_status IS NULL OR from_status IN ("
            "'draft', 'needs_review', 'verified', 'approved', 'superseded'"
            ")",
            name="from_status_valid",
        ),
        CheckConstraint(
            "to_status IN ('draft', 'needs_review', 'verified', 'approved', 'superseded')",
            name="to_status_valid",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    curriculum_version_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("curriculum_versions.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), index=True
    )
    topic_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("topics.id", ondelete="CASCADE"), index=True
    )
    from_status: Mapped[str | None] = mapped_column(Text)
    to_status: Mapped[str] = mapped_column(Text, nullable=False)
    reviewer_label: Mapped[str] = mapped_column(Text, nullable=False)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class Specialization(TimestampMixin, Base):
    """Official B.Tech CSE specialization track introduced from Semester 3 onward."""

    __tablename__ = "specializations"
    __table_args__ = (
        UniqueConstraint("slug", name="uq_specializations_slug"),
        UniqueConstraint("code", name="uq_specializations_code"),
        CheckConstraint("starts_at_semester BETWEEN 1 AND 8", name="starts_sem_range"),
        CheckConstraint("sort_order >= 0", name="sort_order_nonneg"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=text("uuidv7()"))
    slug: Mapped[str] = mapped_column(Text, nullable=False)
    code: Mapped[str] = mapped_column(Text, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    short_name: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    starts_at_semester: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("3")
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class SubjectSpecialization(Base):
    """Many-to-many link allowing shared electives across multiple specialization tracks."""

    __tablename__ = "subject_specializations"
    __table_args__ = (Index("ix_subject_specializations_specialization_id", "specialization_id"),)

    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), primary_key=True
    )
    specialization_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("specializations.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
