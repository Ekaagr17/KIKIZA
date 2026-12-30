"""Idempotent, validated importer CLI for declarative YAML curriculum packs."""

import argparse
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from kikiza_api.core.config import get_settings
from kikiza_api.modules.curriculum.models import (
    CurriculumReviewEvent,
    CurriculumSource,
    CurriculumSourceRef,
    CurriculumVersion,
    Semester,
    Subject,
    SubjectPrerequisite,
    Topic,
    TopicContentBlock,
    TopicPrerequisite,
    Unit,
)
from kikiza_api.modules.curriculum.pack import (
    LoadedPack,
    PackProvenance,
    PackSubtopic,
    load_pack,
    validate_pack,
)
from kikiza_api.modules.practice.models import PracticeQuestion

DEFAULT_PACK_DIR = Path(__file__).resolve().parents[3] / "curriculum" / "packs" / "demo-v1"


def import_pack(
    session: Session,
    pack: LoadedPack,
    *,
    dry_run: bool = False,
    allow_approved_update: bool = False,
) -> dict[str, int]:
    """Validate and idempotently import a curriculum pack into PostgreSQL."""
    errors = validate_pack(pack)
    if errors:
        raise ValueError(f"Pack validation failed with {len(errors)} error(s): {errors[0]}")

    now = datetime.now(UTC)
    manifest = pack.manifest
    counts = {
        "semesters_created": 0,
        "subjects_created": 0,
        "subjects_updated": 0,
        "units_created": 0,
        "topics_created": 0,
        "subtopics_created": 0,
        "blocks_created": 0,
        "questions_created": 0,
        "subject_prereqs_created": 0,
        "topic_prereqs_created": 0,
        "review_events_created": 0,
    }

    existing_version = session.execute(
        select(CurriculumVersion).where(
            CurriculumVersion.programme_key == manifest.programme_key,
            CurriculumVersion.version_code == manifest.version_code,
        )
    ).scalar_one_or_none()
    if (
        existing_version is not None
        and existing_version.status == "approved"
        and not existing_version.is_demo
        and not allow_approved_update
    ):
        raise ValueError(
            f"Refusing to mutate approved non-demo version '{manifest.version_code}'. "
            "Create a new version_code or pass --allow-approved-update explicitly."
        )

    source = session.execute(
        select(CurriculumSource).where(
            CurriculumSource.document_code == manifest.source.document_code
        )
    ).scalar_one_or_none()
    if source is None:
        source = CurriculumSource(
            source_type=manifest.source.source_type,
            title=manifest.source.title,
            document_code=manifest.source.document_code,
            edition_label=manifest.source.edition_label,
            license_classification=manifest.source.license_classification,
            notes=manifest.source.notes,
        )
        session.add(source)
        session.flush()

    if existing_version is None:
        version = CurriculumVersion(
            programme_key=manifest.programme_key,
            version_code=manifest.version_code,
            title=manifest.title,
            status=manifest.status,
            is_demo=manifest.is_demo,
            approved_at=now if manifest.status == "approved" else None,
            reviewed_by=manifest.reviewed_by,
            review_note=manifest.review_note,
        )
        session.add(version)
        session.flush()
        session.add(
            CurriculumReviewEvent(
                curriculum_version_id=version.id,
                from_status=None,
                to_status=manifest.status,
                reviewer_label=manifest.reviewed_by or "curriculum-import",
                note=manifest.review_note or "Initial pack import",
            )
        )
        counts["review_events_created"] += 1
    else:
        version = existing_version
        version.title = manifest.title
        version.is_demo = manifest.is_demo

    subjects_by_code: dict[str, Subject] = {}
    topics_by_slug: dict[str, Topic] = {}
    pending_subject_prereqs: list[tuple[Subject, str, str]] = []
    pending_topic_prereqs: list[tuple[Topic, str, str]] = []

    for sem_spec in pack.semesters:
        sem = session.execute(
            select(Semester).where(
                Semester.curriculum_version_id == version.id,
                Semester.semester_number == sem_spec.semester_number,
            )
        ).scalar_one_or_none()
        if sem is None:
            sem = Semester(
                curriculum_version_id=version.id,
                semester_number=sem_spec.semester_number,
                title=sem_spec.title,
                summary=sem_spec.summary,
                sequence_order=sem_spec.sequence_order,
            )
            session.add(sem)
            session.flush()
            counts["semesters_created"] += 1
        else:
            sem.title = sem_spec.title
            sem.summary = sem_spec.summary
            sem.sequence_order = sem_spec.sequence_order

        for subj_spec in sem_spec.subjects:
            subj = session.execute(
                select(Subject).where(Subject.semester_id == sem.id, Subject.slug == subj_spec.slug)
            ).scalar_one_or_none()
            if subj is None:
                subj = Subject(
                    semester_id=sem.id,
                    code=subj_spec.code,
                    slug=subj_spec.slug,
                    title=subj_spec.title,
                    summary=subj_spec.summary,
                    credits=subj_spec.credits,
                    category=subj_spec.category,
                    subject_kind=subj_spec.subject_kind,
                    sequence_order=subj_spec.sequence_order,
                    status=subj_spec.status,
                    is_demo=manifest.is_demo,
                )
                session.add(subj)
                session.flush()
                counts["subjects_created"] += 1
                session.add(
                    CurriculumReviewEvent(
                        subject_id=subj.id,
                        from_status=None,
                        to_status=subj_spec.status,
                        reviewer_label=subj_spec.provenance.reviewed_by or "curriculum-import",
                        note="Imported from pack",
                    )
                )
                counts["review_events_created"] += 1
            else:
                subj.subject_kind = subj_spec.subject_kind
                subj.summary = subj_spec.summary
                subj.title = subj_spec.title
                subj.sequence_order = subj_spec.sequence_order
                counts["subjects_updated"] += 1

            subjects_by_code[subj_spec.code] = subj
            _ensure_source_ref(session, source, subj_spec.provenance, subject_id=subj.id)

            for sp in subj_spec.prerequisites:
                pending_subject_prereqs.append((subj, sp.code, sp.relation_type))

            for unit_spec in subj_spec.units:
                unit = session.execute(
                    select(Unit).where(
                        Unit.subject_id == subj.id, Unit.unit_number == unit_spec.unit_number
                    )
                ).scalar_one_or_none()
                if unit is None:
                    unit = Unit(
                        subject_id=subj.id,
                        unit_number=unit_spec.unit_number,
                        title=unit_spec.title,
                        summary=unit_spec.summary,
                        sequence_order=unit_spec.sequence_order,
                        estimated_hours=unit_spec.estimated_hours,
                        status=unit_spec.status,
                        is_demo=manifest.is_demo,
                    )
                    session.add(unit)
                    session.flush()
                    counts["units_created"] += 1
                _ensure_source_ref(session, source, unit_spec.provenance, unit_id=unit.id)

                for topic_spec in unit_spec.topics:
                    topic, created = _upsert_topic(
                        session,
                        unit=unit,
                        parent_topic=None,
                        spec=topic_spec,
                        is_demo=manifest.is_demo,
                        counts=counts,
                    )
                    if created:
                        counts["topics_created"] += 1
                    topics_by_slug[topic.slug] = topic
                    _ensure_source_ref(session, source, topic_spec.provenance, topic_id=topic.id)

                    for tp in topic_spec.prerequisites:
                        pending_topic_prereqs.append((topic, tp.slug, tp.relation_type))

                    for sub_spec in topic_spec.subtopics:
                        sub, sub_created = _upsert_topic(
                            session,
                            unit=unit,
                            parent_topic=topic,
                            spec=sub_spec,
                            is_demo=manifest.is_demo,
                            counts=counts,
                        )
                        if sub_created:
                            counts["subtopics_created"] += 1
                        topics_by_slug[sub.slug] = sub
                        _ensure_source_ref(session, source, sub_spec.provenance, topic_id=sub.id)

    for subj, prereq_code, rel_type in pending_subject_prereqs:
        prereq_subj = subjects_by_code[prereq_code]
        exists = session.execute(
            select(SubjectPrerequisite).where(
                SubjectPrerequisite.subject_id == subj.id,
                SubjectPrerequisite.prerequisite_subject_id == prereq_subj.id,
            )
        ).scalar_one_or_none()
        if exists is None:
            session.add(
                SubjectPrerequisite(
                    subject_id=subj.id,
                    prerequisite_subject_id=prereq_subj.id,
                    relation_type=rel_type,
                )
            )
            counts["subject_prereqs_created"] += 1

    for topic, prereq_slug, rel_type in pending_topic_prereqs:
        prereq_topic = topics_by_slug[prereq_slug]
        tp_exists = session.execute(
            select(TopicPrerequisite).where(
                TopicPrerequisite.topic_id == topic.id,
                TopicPrerequisite.prerequisite_topic_id == prereq_topic.id,
            )
        ).scalar_one_or_none()
        if tp_exists is None:
            session.add(
                TopicPrerequisite(
                    topic_id=topic.id,
                    prerequisite_topic_id=prereq_topic.id,
                    relation_type=rel_type,
                )
            )
            counts["topic_prereqs_created"] += 1

    if dry_run:
        session.rollback()
    else:
        session.commit()
    return counts


def _upsert_topic(
    session: Session,
    *,
    unit: Unit,
    parent_topic: Topic | None,
    spec: PackSubtopic,
    is_demo: bool,
    counts: dict[str, int],
) -> tuple[Topic, bool]:
    topic = session.execute(
        select(Topic).where(Topic.unit_id == unit.id, Topic.slug == spec.slug)
    ).scalar_one_or_none()
    created = False
    if topic is None:
        topic = Topic(
            unit_id=unit.id,
            parent_topic_id=parent_topic.id if parent_topic is not None else None,
            slug=spec.slug,
            title=spec.title,
            summary=spec.summary,
            sequence_order=spec.sequence_order,
            estimated_minutes=spec.estimated_minutes,
            difficulty=spec.difficulty,
            topic_archetype=spec.topic_archetype,
            canonical_key=spec.canonical_key,
            status=spec.status,
            is_demo=is_demo,
        )
        session.add(topic)
        session.flush()
        created = True
        session.add(
            CurriculumReviewEvent(
                topic_id=topic.id,
                from_status=None,
                to_status=spec.status,
                reviewer_label=spec.provenance.reviewed_by or "curriculum-import",
                note="Imported from pack",
            )
        )
        counts["review_events_created"] += 1
    else:
        topic.parent_topic_id = parent_topic.id if parent_topic is not None else None
        topic.topic_archetype = spec.topic_archetype
        topic.sequence_order = spec.sequence_order
        topic.difficulty = spec.difficulty
        topic.summary = spec.summary
        topic.estimated_minutes = spec.estimated_minutes
        topic.canonical_key = spec.canonical_key

    for blk in spec.content_blocks:
        existing_blk = session.execute(
            select(TopicContentBlock).where(
                TopicContentBlock.topic_id == topic.id,
                TopicContentBlock.pillar == blk.pillar,
                TopicContentBlock.sequence_order == blk.sequence_order,
            )
        ).scalar_one_or_none()
        if existing_blk is None:
            session.add(
                TopicContentBlock(
                    topic_id=topic.id,
                    pillar=blk.pillar,
                    content_kind=blk.content_kind,
                    title=blk.title,
                    body_markdown=blk.body_markdown,
                    payload_json=blk.payload_json,
                    sequence_order=blk.sequence_order,
                    origin_kind=blk.origin_kind,
                    status=blk.status,
                )
            )
            counts["blocks_created"] += 1

    for q in spec.questions:
        existing_q = session.execute(
            select(PracticeQuestion).where(
                PracticeQuestion.topic_id == topic.id,
                PracticeQuestion.code == q.code,
            )
        ).scalar_one_or_none()
        if existing_q is None:
            session.add(
                PracticeQuestion(
                    topic_id=topic.id,
                    code=q.code,
                    question_type=q.question_type,
                    prompt=q.prompt,
                    options_json=q.options,
                    correct_option_index=q.correct_option_index,
                    explanation=q.explanation,
                    difficulty=q.difficulty,
                    sequence_order=q.sequence_order,
                    origin_kind=q.origin_kind,
                    status=q.status,
                    is_demo=is_demo,
                )
            )
            counts["questions_created"] += 1

    return topic, created


def _ensure_source_ref(
    session: Session,
    source: CurriculumSource,
    prov: PackProvenance,
    *,
    subject_id: object = None,
    unit_id: object = None,
    topic_id: object = None,
) -> None:
    existing = session.execute(
        select(CurriculumSourceRef).where(
            CurriculumSourceRef.source_id == source.id,
            CurriculumSourceRef.section_ref == prov.section_ref,
        )
    ).scalar_one_or_none()
    if existing is None:
        session.add(
            CurriculumSourceRef(
                source_id=source.id,
                subject_id=subject_id,
                unit_id=unit_id,
                topic_id=topic_id,
                page_range=prov.page_range,
                section_ref=prov.section_ref,
                import_method=prov.import_method,
                verification_status=prov.verification_status,
                reviewed_by=prov.reviewed_by,
                reviewed_at=datetime.now(UTC) if prov.verification_status == "verified" else None,
                notes=prov.notes,
            )
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Import a validated YAML curriculum pack.")
    parser.add_argument("pack_dir", nargs="?", type=Path, default=DEFAULT_PACK_DIR)
    parser.add_argument("--dry-run", action="store_true", help="Validate & roll back changes.")
    parser.add_argument(
        "--allow-approved-update",
        action="store_true",
        help="Explicitly allow updating an approved non-demo version.",
    )
    args = parser.parse_args()

    settings = get_settings()
    pack = load_pack(args.pack_dir)
    if pack.manifest.is_demo and settings.kikiza_env == "production":
        raise SystemExit("Refusing to import demo curriculum pack in production environment.")
    if not settings.database_url:
        raise SystemExit("DATABASE_URL must be set to import curriculum data.")

    engine = create_engine(settings.database_url)
    try:
        with Session(engine) as session:
            counts = import_pack(
                session,
                pack,
                dry_run=args.dry_run,
                allow_approved_update=args.allow_approved_update,
            )
            mode = "DRY-RUN" if args.dry_run else "IMPORT"
            print(f"{mode} complete ({pack.manifest.version_code}): {counts}")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
