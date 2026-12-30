"""PostgreSQL repository layer for student-visible curriculum & DAG safety."""

import uuid

from sqlalchemy import func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.content_policy import (
    allowed_content_statuses,
    allowed_hierarchy_statuses,
)
from kikiza_api.modules.curriculum.models import (
    CurriculumSource,
    CurriculumSourceRef,
    CurriculumVersion,
    Semester,
    Specialization,
    Subject,
    SubjectPrerequisite,
    SubjectSpecialization,
    Topic,
    TopicContentBlock,
    TopicPrerequisite,
    Unit,
)

EXCLUDED_SUBJECT_CODES: tuple[str, ...] = ("EC-6", "PROJ4146")


class PrerequisiteCycleError(ValueError):
    """Raised when inserting a prerequisite edge would introduce a cycle."""


async def get_active_curriculum_version(
    session: AsyncSession, programme_key: str = "btech-cse"
) -> CurriculumVersion | None:
    """Return the latest visible curriculum version (approved only unless local preview enabled)."""
    allowed = allowed_hierarchy_statuses()
    stmt = (
        select(CurriculumVersion)
        .where(
            CurriculumVersion.programme_key == programme_key,
            CurriculumVersion.status.in_(allowed),
        )
        .order_by(
            CurriculumVersion.is_demo.asc(),
            CurriculumVersion.approved_at.desc().nullslast(),
            CurriculumVersion.created_at.desc(),
        )
        .limit(1)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def list_semesters_with_counts(
    session: AsyncSession, curriculum_version_id: uuid.UUID
) -> list[tuple[Semester, int]]:
    """Return ordered Semesters 1-8 with count of visible subjects in each."""
    allowed = allowed_hierarchy_statuses()
    stmt = (
        select(Semester, func.count(Subject.id))
        .outerjoin(
            Subject,
            (Subject.semester_id == Semester.id)
            & (Subject.status.in_(allowed))
            & (Subject.code.notin_(EXCLUDED_SUBJECT_CODES)),
        )
        .where(Semester.curriculum_version_id == curriculum_version_id)
        .group_by(Semester.id)
        .order_by(Semester.sequence_order.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], int(row[1])) for row in rows]


async def get_semester_by_id(
    session: AsyncSession, semester_id: uuid.UUID, curriculum_version_id: uuid.UUID
) -> Semester | None:
    stmt = select(Semester).where(
        Semester.id == semester_id,
        Semester.curriculum_version_id == curriculum_version_id,
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def list_specializations_with_counts(
    session: AsyncSession, curriculum_version_id: uuid.UUID
) -> list[tuple[Specialization, int]]:
    """Return active specializations ordered by sort_order with visible subject counts."""
    allowed = allowed_hierarchy_statuses()
    count_subq = (
        select(
            SubjectSpecialization.specialization_id.label("spec_id"),
            func.count(func.distinct(Subject.id)).label("subject_count"),
        )
        .join(Subject, Subject.id == SubjectSpecialization.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(
            Semester.curriculum_version_id == curriculum_version_id,
            Subject.status.in_(allowed),
            Subject.code.notin_(EXCLUDED_SUBJECT_CODES),
        )
        .group_by(SubjectSpecialization.specialization_id)
        .subquery()
    )
    stmt = (
        select(Specialization, func.coalesce(count_subq.c.subject_count, 0))
        .outerjoin(count_subq, count_subq.c.spec_id == Specialization.id)
        .where(Specialization.is_active.is_(True))
        .order_by(Specialization.sort_order.asc(), Specialization.name.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], int(row[1])) for row in rows]


async def list_specialization_slugs_for_subjects(
    session: AsyncSession, subject_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[str]]:
    """Return ordered specialization slugs mapped by subject_id."""
    if not subject_ids:
        return {}
    stmt = (
        select(SubjectSpecialization.subject_id, Specialization.slug)
        .join(Specialization, Specialization.id == SubjectSpecialization.specialization_id)
        .where(
            SubjectSpecialization.subject_id.in_(subject_ids),
            Specialization.is_active.is_(True),
        )
        .order_by(Specialization.sort_order.asc(), Specialization.slug.asc())
    )
    mapping: dict[uuid.UUID, list[str]] = {}
    for subj_id, spec_slug in (await session.execute(stmt)).all():
        mapping.setdefault(subj_id, []).append(str(spec_slug))
    return mapping


async def list_approved_subjects_in_semester(
    session: AsyncSession,
    semester_id: uuid.UUID,
    *,
    specialization_slug: str | None = None,
    limit: int,
    offset: int,
) -> tuple[list[tuple[Subject, int, int]], int]:
    """Return paginated visible subjects with visible unit and topic counts."""
    allowed = allowed_hierarchy_statuses()
    filters = [
        Subject.semester_id == semester_id,
        Subject.status.in_(allowed),
        Subject.code.notin_(EXCLUDED_SUBJECT_CODES),
    ]
    if specialization_slug is not None and specialization_slug.strip():
        spec_match_subq = (
            select(SubjectSpecialization.subject_id)
            .join(Specialization, Specialization.id == SubjectSpecialization.specialization_id)
            .where(
                Specialization.slug == specialization_slug.strip(),
                Specialization.is_active.is_(True),
            )
        )
        filters.append(
            or_(
                Subject.subject_track_type == "core",
                Subject.id.in_(spec_match_subq),
            )
        )

    total_stmt = select(func.count(Subject.id)).where(*filters)
    total = int((await session.execute(total_stmt)).scalar_one())

    stmt = (
        select(
            Subject,
            func.count(func.distinct(Unit.id)),
            func.count(func.distinct(Topic.id)),
        )
        .outerjoin(Unit, (Unit.subject_id == Subject.id) & (Unit.status.in_(allowed)))
        .outerjoin(Topic, (Topic.unit_id == Unit.id) & (Topic.status.in_(allowed)))
        .where(*filters)
        .group_by(Subject.id)
        .order_by(Subject.subject_track_type.asc(), Subject.sequence_order.asc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], int(row[1]), int(row[2])) for row in rows], total


async def get_approved_subject_by_slug(
    session: AsyncSession, curriculum_version_id: uuid.UUID, subject_slug: str
) -> tuple[Subject, Semester] | None:
    allowed = allowed_hierarchy_statuses()
    stmt = (
        select(Subject, Semester)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(
            Semester.curriculum_version_id == curriculum_version_id,
            Subject.slug == subject_slug,
            Subject.status.in_(allowed),
            Subject.code.notin_(EXCLUDED_SUBJECT_CODES),
        )
        .limit(1)
    )
    row = (await session.execute(stmt)).first()
    return (row[0], row[1]) if row is not None else None


async def list_approved_units_and_topics(
    session: AsyncSession, subject_id: uuid.UUID
) -> tuple[list[Unit], list[Topic], dict[uuid.UUID, list[str]]]:
    """Return visible units, ordered visible topics, and visible prerequisite slugs."""
    allowed = allowed_hierarchy_statuses()
    units_stmt = (
        select(Unit)
        .where(Unit.subject_id == subject_id, Unit.status.in_(allowed))
        .order_by(Unit.sequence_order.asc())
    )
    units = list((await session.execute(units_stmt)).scalars().all())
    if not units:
        return [], [], {}

    unit_ids = [unit.id for unit in units]
    topics_stmt = (
        select(Topic)
        .where(
            Topic.unit_id.in_(unit_ids),
            Topic.status.in_(allowed),
            Topic.parent_topic_id.is_(None),
        )
        .order_by(Topic.unit_id.asc(), Topic.sequence_order.asc())
    )
    topics = list((await session.execute(topics_stmt)).scalars().all())
    if not topics:
        return units, [], {}

    topic_ids = [topic.id for topic in topics]
    prereq_stmt = (
        select(TopicPrerequisite.topic_id, Topic.slug)
        .join(Topic, Topic.id == TopicPrerequisite.prerequisite_topic_id)
        .where(
            TopicPrerequisite.topic_id.in_(topic_ids),
            Topic.status.in_(allowed),
        )
        .order_by(Topic.sequence_order.asc())
    )
    prereq_map: dict[uuid.UUID, list[str]] = {}
    for topic_id, prereq_slug in (await session.execute(prereq_stmt)).all():
        prereq_map.setdefault(topic_id, []).append(str(prereq_slug))

    return units, topics, prereq_map


async def get_approved_topic_context(
    session: AsyncSession, curriculum_version_id: uuid.UUID, topic_slug: str
) -> tuple[Topic, Unit, Subject, Semester] | None:
    """Resolve a visible topic strictly inside a visible version/subject/unit chain."""
    allowed = allowed_hierarchy_statuses()
    stmt = (
        select(Topic, Unit, Subject, Semester)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(
            Semester.curriculum_version_id == curriculum_version_id,
            Topic.slug == topic_slug,
            Topic.status.in_(allowed),
            Unit.status.in_(allowed),
            Subject.status.in_(allowed),
            Subject.code.notin_(EXCLUDED_SUBJECT_CODES),
        )
        .limit(1)
    )
    row = (await session.execute(stmt)).first()
    return (row[0], row[1], row[2], row[3]) if row is not None else None


async def list_topic_prerequisites(
    session: AsyncSession, topic_id: uuid.UUID
) -> list[tuple[Topic, str]]:
    """Return visible prerequisite topics and their relation types."""
    allowed = allowed_hierarchy_statuses()
    stmt = (
        select(Topic, TopicPrerequisite.relation_type)
        .join(TopicPrerequisite, TopicPrerequisite.prerequisite_topic_id == Topic.id)
        .where(
            TopicPrerequisite.topic_id == topic_id,
            Topic.status.in_(allowed),
        )
        .order_by(Topic.sequence_order.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], str(row[1])) for row in rows]


async def list_student_visible_content_blocks(
    session: AsyncSession, topic_id: uuid.UUID
) -> list[TopicContentBlock]:
    """Return published non-AI-draft learning blocks (or draft authored in local preview)."""
    stmt = (
        select(TopicContentBlock)
        .where(
            TopicContentBlock.topic_id == topic_id,
            TopicContentBlock.status.in_(allowed_content_statuses()),
            TopicContentBlock.origin_kind != "ai_draft",
        )
        .order_by(TopicContentBlock.pillar.asc(), TopicContentBlock.sequence_order.asc())
    )
    return list((await session.execute(stmt)).scalars().all())


async def list_topic_provenance(
    session: AsyncSession, topic_id: uuid.UUID
) -> list[tuple[CurriculumSource, CurriculumSourceRef]]:
    stmt = (
        select(CurriculumSource, CurriculumSourceRef)
        .join(CurriculumSourceRef, CurriculumSourceRef.source_id == CurriculumSource.id)
        .where(CurriculumSourceRef.topic_id == topic_id)
        .order_by(CurriculumSourceRef.created_at.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], row[1]) for row in rows]


async def add_prerequisite_edge_checked(
    session: AsyncSession,
    *,
    topic_id: uuid.UUID,
    prerequisite_topic_id: uuid.UUID,
    relation_type: str = "required",
) -> TopicPrerequisite:
    """Insert a prerequisite edge while preventing self-loops and multi-hop cycles.

    Acquires a transaction-scoped PostgreSQL advisory lock so concurrent opposing
    writes (e.g., A->B and B->A) cannot slip past the recursive CTE check.
    """
    if topic_id == prerequisite_topic_id:
        raise PrerequisiteCycleError("A topic cannot be a prerequisite of itself.")

    # Fixed namespace key for curriculum DAG mutations.
    await session.execute(text("SELECT pg_advisory_xact_lock(2026122301)"))

    # Check if topic_id is already reachable by following prerequisites from prerequisite_topic_id.
    cycle_query = text(
        """
        WITH RECURSIVE reachable(node_id) AS (
            SELECT prerequisite_topic_id
            FROM topic_prerequisites
            WHERE topic_id = :start_id
            UNION
            SELECT tp.prerequisite_topic_id
            FROM topic_prerequisites tp
            INNER JOIN reachable r ON tp.topic_id = r.node_id
        )
        SELECT 1 FROM reachable WHERE node_id = :target_id LIMIT 1
        """
    )
    found = (
        await session.execute(
            cycle_query,
            {"start_id": prerequisite_topic_id, "target_id": topic_id},
        )
    ).scalar_one_or_none()
    if found is not None:
        raise PrerequisiteCycleError("Adding this prerequisite edge would create a cycle.")

    edge = TopicPrerequisite(
        topic_id=topic_id,
        prerequisite_topic_id=prerequisite_topic_id,
        relation_type=relation_type,
    )
    session.add(edge)
    await session.flush()
    return edge


async def list_subject_prerequisites(
    session: AsyncSession, subject_id: uuid.UUID
) -> list[tuple[Subject, str]]:
    """Return approved prerequisite subjects and their relation types."""
    stmt = (
        select(Subject, SubjectPrerequisite.relation_type)
        .join(Subject, Subject.id == SubjectPrerequisite.prerequisite_subject_id)
        .where(
            SubjectPrerequisite.subject_id == subject_id,
            Subject.status.in_(allowed_hierarchy_statuses()),
        )
        .order_by(Subject.code.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], str(row[1])) for row in rows]


async def list_subtopics_for_topic(
    session: AsyncSession, parent_topic_id: uuid.UUID
) -> list[Topic]:
    stmt = (
        select(Topic)
        .where(
            Topic.parent_topic_id == parent_topic_id,
            Topic.status.in_(allowed_hierarchy_statuses()),
        )
        .order_by(Topic.sequence_order.asc())
    )
    return list((await session.execute(stmt)).scalars().all())


async def list_subtopics_by_parents(
    session: AsyncSession, parent_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[Topic]]:
    """Return visible subtopics grouped by parent_topic_id in sequence order."""
    if not parent_ids:
        return {}
    stmt = (
        select(Topic)
        .where(
            Topic.parent_topic_id.in_(parent_ids),
            Topic.status.in_(allowed_hierarchy_statuses()),
        )
        .order_by(Topic.parent_topic_id.asc(), Topic.sequence_order.asc())
    )
    grouped: dict[uuid.UUID, list[Topic]] = {}
    for row in (await session.execute(stmt)).scalars().all():
        if row.parent_topic_id is not None:
            grouped.setdefault(row.parent_topic_id, []).append(row)
    return grouped


async def get_topic_ref_by_id(session: AsyncSession, topic_id: uuid.UUID) -> tuple[str, str] | None:
    stmt = (
        select(Topic.slug, Topic.title)
        .where(Topic.id == topic_id, Topic.status.in_(allowed_hierarchy_statuses()))
        .limit(1)
    )
    row = (await session.execute(stmt)).first()
    return (str(row[0]), str(row[1])) if row is not None else None


async def add_subject_prerequisite_edge_checked(
    session: AsyncSession,
    *,
    subject_id: uuid.UUID,
    prerequisite_subject_id: uuid.UUID,
    relation_type: str = "required",
) -> SubjectPrerequisite:
    """Insert a subject prerequisite edge while preventing self-loops and multi-hop cycles."""
    if subject_id == prerequisite_subject_id:
        raise PrerequisiteCycleError("A subject cannot be a prerequisite of itself.")

    await session.execute(text("SELECT pg_advisory_xact_lock(2026122302)"))

    cycle_query = text(
        """
        WITH RECURSIVE reachable(node_id) AS (
            SELECT prerequisite_subject_id
            FROM subject_prerequisites
            WHERE subject_id = :start_id
            UNION
            SELECT sp.prerequisite_subject_id
            FROM subject_prerequisites sp
            INNER JOIN reachable r ON sp.subject_id = r.node_id
        )
        SELECT 1 FROM reachable WHERE node_id = :target_id LIMIT 1
        """
    )
    found = (
        await session.execute(
            cycle_query,
            {"start_id": prerequisite_subject_id, "target_id": subject_id},
        )
    ).scalar_one_or_none()
    if found is not None:
        raise PrerequisiteCycleError("Adding this subject prerequisite edge would create a cycle.")

    edge = SubjectPrerequisite(
        subject_id=subject_id,
        prerequisite_subject_id=prerequisite_subject_id,
        relation_type=relation_type,
    )
    session.add(edge)
    await session.flush()
    return edge
