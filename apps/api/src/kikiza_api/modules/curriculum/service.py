"""Service orchestration for read-only curriculum & demo API endpoints."""

import uuid
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.modules.curriculum import repository
from kikiza_api.modules.curriculum.schemas import (
    ContentBlockResponse,
    ContentOriginKind,
    ContentPillar,
    CurriculumVersionSummary,
    DifficultyLevel,
    PrerequisiteRef,
    PrerequisiteRelation,
    ProvenanceSummary,
    SemesterListResponse,
    SemesterSummary,
    SpecializationListResponse,
    SpecializationSummary,
    SubjectDetailResponse,
    SubjectKind,
    SubjectListResponse,
    SubjectPrerequisiteRef,
    SubjectSummary,
    SubjectTrackType,
    SubtopicSummary,
    TopicArchetype,
    TopicDetailResponse,
    TopicSummary,
    UnitDetail,
)

MAX_PAGE_LIMIT = 100


class CurriculumNotFoundError(LookupError):
    """Raised when an approved curriculum resource does not exist."""


_REDACTED_PRACTICE_KEYS = frozenset({"correctIndex", "correct_option_index", "explanation"})


def _sanitize_block_payload(pillar: str, payload: dict[str, object]) -> dict[str, object]:
    """Defense-in-depth: never leak answer keys or explanations inside GET content blocks."""
    if pillar != "practice":
        return payload
    return {k: v for k, v in payload.items() if k not in _REDACTED_PRACTICE_KEYS}


def _to_version_summary(version: object) -> CurriculumVersionSummary:
    return CurriculumVersionSummary.model_validate(version)


async def get_semesters(session: AsyncSession) -> SemesterListResponse:
    version = await repository.get_active_curriculum_version(session)
    if version is None:
        return SemesterListResponse(curriculum_version=None, items=[], total=0)

    rows = await repository.list_semesters_with_counts(session, version.id)
    items = [
        SemesterSummary(
            id=sem.id,
            semester_number=sem.semester_number,
            title=sem.title,
            summary=sem.summary,
            subject_count=subject_count,
            is_demo=version.is_demo,
        )
        for sem, subject_count in rows
    ]
    return SemesterListResponse(
        curriculum_version=_to_version_summary(version),
        items=items,
        total=len(items),
    )


async def get_specializations(session: AsyncSession) -> SpecializationListResponse:
    version = await repository.get_active_curriculum_version(session)
    if version is None:
        return SpecializationListResponse(items=[], total=0)
    rows = await repository.list_specializations_with_counts(session, version.id)
    items = [
        SpecializationSummary(
            id=spec.id,
            slug=spec.slug,
            code=spec.code,
            name=spec.name,
            short_name=spec.short_name,
            description=spec.description,
            starts_at_semester=spec.starts_at_semester,
            sort_order=spec.sort_order,
            subject_count=subject_count,
        )
        for spec, subject_count in rows
    ]
    return SpecializationListResponse(items=items, total=len(items))


async def get_subjects_in_semester(
    session: AsyncSession,
    semester_id: uuid.UUID,
    *,
    specialization_slug: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> SubjectListResponse:
    bounded_limit = max(1, min(limit, MAX_PAGE_LIMIT))
    bounded_offset = max(0, offset)

    version = await repository.get_active_curriculum_version(session)
    if version is None:
        raise CurriculumNotFoundError("No approved curriculum version is available")

    semester = await repository.get_semester_by_id(session, semester_id, version.id)
    if semester is None:
        raise CurriculumNotFoundError("Semester not found")

    rows, total = await repository.list_approved_subjects_in_semester(
        session,
        semester.id,
        specialization_slug=specialization_slug,
        limit=bounded_limit,
        offset=bounded_offset,
    )
    spec_map = await repository.list_specialization_slugs_for_subjects(
        session, [subject.id for subject, _, _ in rows]
    )
    items = [
        SubjectSummary(
            id=subject.id,
            semester_id=subject.semester_id,
            semester_number=semester.semester_number,
            code=subject.code,
            slug=subject.slug,
            title=subject.title,
            summary=subject.summary,
            credits=float(subject.credits) if subject.credits is not None else None,
            category=subject.category,
            subject_kind=cast(SubjectKind, subject.subject_kind),
            subject_track_type=cast(SubjectTrackType, subject.subject_track_type),
            specialization_slugs=spec_map.get(subject.id, []),
            unit_count=unit_count,
            topic_count=topic_count,
            is_demo=subject.is_demo,
        )
        for subject, unit_count, topic_count in rows
    ]
    return SubjectListResponse(items=items, total=total, limit=bounded_limit, offset=bounded_offset)


async def get_subject_detail(session: AsyncSession, subject_slug: str) -> SubjectDetailResponse:
    version = await repository.get_active_curriculum_version(session)
    if version is None:
        raise CurriculumNotFoundError("No approved curriculum version is available")

    found = await repository.get_approved_subject_by_slug(session, version.id, subject_slug)
    if found is None:
        raise CurriculumNotFoundError("Subject not found")

    subject, semester = found
    spec_map = await repository.list_specialization_slugs_for_subjects(session, [subject.id])
    subject_prereq_rows = await repository.list_subject_prerequisites(session, subject.id)
    units, topics, prereq_map = await repository.list_approved_units_and_topics(session, subject.id)
    subtopics_map = await repository.list_subtopics_by_parents(session, [t.id for t in topics])

    topics_by_unit: dict[uuid.UUID, list[TopicSummary]] = {}
    for topic in topics:
        nested = subtopics_map.get(topic.id, [])
        topics_by_unit.setdefault(topic.unit_id, []).append(
            TopicSummary(
                id=topic.id,
                parent_topic_id=topic.parent_topic_id,
                slug=topic.slug,
                title=topic.title,
                summary=topic.summary,
                sequence_order=topic.sequence_order,
                estimated_minutes=topic.estimated_minutes,
                difficulty=cast(DifficultyLevel, topic.difficulty),
                topic_archetype=cast(TopicArchetype, topic.topic_archetype),
                subtopic_count=len(nested),
                subtopics=[
                    SubtopicSummary(
                        id=st.id,
                        slug=st.slug,
                        title=st.title,
                        summary=st.summary,
                        sequence_order=st.sequence_order,
                        estimated_minutes=st.estimated_minutes,
                        difficulty=cast(DifficultyLevel, st.difficulty),
                        topic_archetype=cast(TopicArchetype, st.topic_archetype),
                        is_demo=st.is_demo,
                    )
                    for st in nested
                ],
                is_demo=topic.is_demo,
                prerequisite_slugs=prereq_map.get(topic.id, []),
            )
        )

    unit_details = [
        UnitDetail(
            id=unit.id,
            unit_number=unit.unit_number,
            title=unit.title,
            summary=unit.summary,
            sequence_order=unit.sequence_order,
            estimated_hours=(
                float(unit.estimated_hours) if unit.estimated_hours is not None else None
            ),
            is_demo=unit.is_demo,
            topics=topics_by_unit.get(unit.id, []),
        )
        for unit in units
    ]

    return SubjectDetailResponse(
        id=subject.id,
        code=subject.code,
        slug=subject.slug,
        title=subject.title,
        summary=subject.summary,
        credits=float(subject.credits) if subject.credits is not None else None,
        category=subject.category,
        subject_kind=cast(SubjectKind, subject.subject_kind),
        subject_track_type=cast(SubjectTrackType, subject.subject_track_type),
        specialization_slugs=spec_map.get(subject.id, []),
        semester_number=semester.semester_number,
        semester_title=semester.title,
        is_demo=subject.is_demo,
        prerequisites=[
            SubjectPrerequisiteRef(
                subject_id=ps.id,
                code=ps.code,
                slug=ps.slug,
                title=ps.title,
                relation_type=cast(PrerequisiteRelation, rel_type),
            )
            for ps, rel_type in subject_prereq_rows
        ],
        units=unit_details,
    )


async def get_topic_detail(session: AsyncSession, topic_slug: str) -> TopicDetailResponse:
    version = await repository.get_active_curriculum_version(session)
    if version is None:
        raise CurriculumNotFoundError("No approved curriculum version is available")

    found = await repository.get_approved_topic_context(session, version.id, topic_slug)
    if found is None:
        raise CurriculumNotFoundError("Topic not found")

    topic, unit, subject, semester = found
    prereq_rows = await repository.list_topic_prerequisites(session, topic.id)
    subtopic_rows = await repository.list_subtopics_for_topic(session, topic.id)
    parent_ref = (
        await repository.get_topic_ref_by_id(session, topic.parent_topic_id)
        if topic.parent_topic_id is not None
        else None
    )
    parent_slug = parent_ref[0] if parent_ref is not None else None
    parent_title = parent_ref[1] if parent_ref is not None else None
    blocks = await repository.list_student_visible_content_blocks(session, topic.id)
    provenance_rows = await repository.list_topic_provenance(session, topic.id)

    # Determine prev/next approved topics inside the same subject for smooth navigation.
    _, ordered_topics, _ = await repository.list_approved_units_and_topics(session, subject.id)
    prev_slug: str | None = None
    next_slug: str | None = None
    for idx, candidate in enumerate(ordered_topics):
        if candidate.id == topic.id:
            if idx > 0:
                prev_slug = ordered_topics[idx - 1].slug
            if idx + 1 < len(ordered_topics):
                next_slug = ordered_topics[idx + 1].slug
            break

    return TopicDetailResponse(
        id=topic.id,
        slug=topic.slug,
        title=topic.title,
        summary=topic.summary,
        estimated_minutes=topic.estimated_minutes,
        difficulty=cast(DifficultyLevel, topic.difficulty),
        topic_archetype=cast(TopicArchetype, topic.topic_archetype),
        parent_topic_slug=parent_slug,
        parent_topic_title=parent_title,
        is_demo=topic.is_demo,
        subject_slug=subject.slug,
        subject_title=subject.title,
        semester_number=semester.semester_number,
        unit_number=unit.unit_number,
        unit_title=unit.title,
        prerequisites=[
            PrerequisiteRef(
                topic_id=pt.id,
                slug=pt.slug,
                title=pt.title,
                relation_type=cast(PrerequisiteRelation, rel_type),
            )
            for pt, rel_type in prereq_rows
        ],
        subtopics=[
            TopicSummary(
                id=st.id,
                parent_topic_id=st.parent_topic_id,
                slug=st.slug,
                title=st.title,
                summary=st.summary,
                sequence_order=st.sequence_order,
                estimated_minutes=st.estimated_minutes,
                difficulty=cast(DifficultyLevel, st.difficulty),
                topic_archetype=cast(TopicArchetype, st.topic_archetype),
                subtopic_count=0,
                is_demo=st.is_demo,
                prerequisite_slugs=[],
            )
            for st in subtopic_rows
        ],
        content_blocks=[
            ContentBlockResponse(
                id=block.id,
                pillar=cast(ContentPillar, block.pillar),
                content_kind=block.content_kind,
                title=block.title,
                body_markdown=block.body_markdown,
                payload_json=_sanitize_block_payload(block.pillar, block.payload_json),
                sequence_order=block.sequence_order,
                origin_kind=cast(ContentOriginKind, block.origin_kind),
            )
            for block in blocks
        ],
        provenance=[
            ProvenanceSummary(
                source_title=src.title,
                source_type=src.source_type,
                license_classification=src.license_classification,
                section_ref=ref.section_ref,
                page_range=ref.page_range,
                verification_status=ref.verification_status,
                reviewed_by=ref.reviewed_by,
            )
            for src, ref in provenance_rows
        ],
        prev_topic_slug=prev_slug,
        next_topic_slug=next_slug,
    )
