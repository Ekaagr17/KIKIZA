"""PostgreSQL repository layer for student-visible questions and attempt logs."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.content_policy import (
    allowed_content_statuses,
    allowed_hierarchy_statuses,
)
from kikiza_api.modules.curriculum.models import Semester, Subject, Topic, Unit
from kikiza_api.modules.practice.models import PracticeQuestion, QuestionAttempt


async def list_student_visible_questions_for_topic(
    session: AsyncSession, topic_id: uuid.UUID
) -> list[PracticeQuestion]:
    stmt = (
        select(PracticeQuestion)
        .where(
            PracticeQuestion.topic_id == topic_id,
            PracticeQuestion.status.in_(allowed_content_statuses()),
            PracticeQuestion.origin_kind != "ai_draft",
        )
        .order_by(PracticeQuestion.sequence_order.asc())
    )
    return list((await session.execute(stmt)).scalars().all())


async def get_student_visible_question_with_topic(
    session: AsyncSession,
    *,
    question_id: uuid.UUID,
    curriculum_version_id: uuid.UUID,
) -> tuple[PracticeQuestion, Topic] | None:
    """Resolve a published non-AI-draft question strictly within an approved syllabus chain."""
    stmt = (
        select(PracticeQuestion, Topic)
        .join(Topic, Topic.id == PracticeQuestion.topic_id)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(
            PracticeQuestion.id == question_id,
            PracticeQuestion.status.in_(allowed_content_statuses()),
            PracticeQuestion.origin_kind != "ai_draft",
            Semester.curriculum_version_id == curriculum_version_id,
            Topic.status.in_(allowed_hierarchy_statuses()),
            Unit.status.in_(allowed_hierarchy_statuses()),
            Subject.status.in_(allowed_hierarchy_statuses()),
        )
        .limit(1)
    )
    row = (await session.execute(stmt)).first()
    return (row[0], row[1]) if row is not None else None


async def record_attempt(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    question_id: uuid.UUID,
    selected_option_index: int,
    is_correct: bool,
    selected_indices_json: list[int] | None = None,
    submitted_numerical: object | None = None,
) -> QuestionAttempt:
    from decimal import Decimal

    num_val = submitted_numerical if isinstance(submitted_numerical, Decimal) else None
    attempt = QuestionAttempt(
        user_id=user_id,
        question_id=question_id,
        selected_option_index=selected_option_index,
        selected_indices_json=selected_indices_json,
        submitted_numerical=num_val,
        is_correct=is_correct,
    )
    session.add(attempt)
    await session.flush()
    return attempt


async def list_user_attempts(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_slug: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[tuple[QuestionAttempt, PracticeQuestion, Topic]], int]:
    """Return paginated attempt history strictly scoped to ``user_id``."""
    base_filters = [QuestionAttempt.user_id == user_id]
    if topic_slug is not None:
        base_filters.append(Topic.slug == topic_slug)

    count_stmt = (
        select(func.count(QuestionAttempt.id))
        .join(PracticeQuestion, PracticeQuestion.id == QuestionAttempt.question_id)
        .join(Topic, Topic.id == PracticeQuestion.topic_id)
        .where(*base_filters)
    )
    total = int((await session.execute(count_stmt)).scalar_one())

    stmt = (
        select(QuestionAttempt, PracticeQuestion, Topic)
        .join(PracticeQuestion, PracticeQuestion.id == QuestionAttempt.question_id)
        .join(Topic, Topic.id == PracticeQuestion.topic_id)
        .where(*base_filters)
        .order_by(QuestionAttempt.submitted_at.desc(), QuestionAttempt.id.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], row[1], row[2]) for row in rows], total


async def list_practice_catalog(
    session: AsyncSession,
    *,
    curriculum_version_id: uuid.UUID,
    difficulty: str | None = None,
    topic_slug: str | None = None,
    subject_slug: str | None = None,
    specialization_slug: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[tuple[PracticeQuestion, Topic, Subject, Semester]], int]:
    """Return published non-AI-draft MCQ catalog filtered by difficulty/topic/subject/track."""
    from sqlalchemy import or_

    from kikiza_api.modules.curriculum.models import (
        Specialization,
        SubjectSpecialization,
        Unit,
    )

    filters = [
        PracticeQuestion.status.in_(allowed_content_statuses()),
        PracticeQuestion.origin_kind != "ai_draft",
        Semester.curriculum_version_id == curriculum_version_id,
        Topic.status.in_(allowed_hierarchy_statuses()),
        Unit.status.in_(allowed_hierarchy_statuses()),
        Subject.status.in_(allowed_hierarchy_statuses()),
    ]
    if difficulty is not None:
        filters.append(PracticeQuestion.difficulty == difficulty)
    if topic_slug is not None:
        filters.append(Topic.slug == topic_slug)
    if subject_slug is not None:
        filters.append(Subject.slug == subject_slug)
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

    count_stmt = (
        select(func.count(PracticeQuestion.id))
        .join(Topic, Topic.id == PracticeQuestion.topic_id)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(*filters)
    )
    total = int((await session.execute(count_stmt)).scalar_one())

    stmt = (
        select(PracticeQuestion, Topic, Subject, Semester)
        .join(Topic, Topic.id == PracticeQuestion.topic_id)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(*filters)
        .order_by(
            Semester.semester_number.asc(),
            Subject.sequence_order.asc(),
            Topic.sequence_order.asc(),
            PracticeQuestion.sequence_order.asc(),
        )
        .limit(limit)
        .offset(offset)
    )
    rows = (await session.execute(stmt)).all()
    return [(r[0], r[1], r[2], r[3]) for r in rows], total


async def list_user_mistakes(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> list[tuple[PracticeQuestion, Topic, Subject, int, object]]:
    """Return questions where the signed-in student's latest attempt was incorrect."""
    from kikiza_api.modules.curriculum.models import Unit

    stmt = (
        select(QuestionAttempt, PracticeQuestion, Topic, Subject)
        .join(PracticeQuestion, PracticeQuestion.id == QuestionAttempt.question_id)
        .join(Topic, Topic.id == PracticeQuestion.topic_id)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .where(
            QuestionAttempt.user_id == user_id,
            PracticeQuestion.status.in_(allowed_content_statuses()),
            PracticeQuestion.origin_kind != "ai_draft",
        )
        .order_by(QuestionAttempt.submitted_at.desc(), QuestionAttempt.id.desc())
    )
    rows = (await session.execute(stmt)).all()

    latest_by_question: dict[uuid.UUID, tuple[PracticeQuestion, Topic, Subject, bool, object]] = {}
    wrong_counts: dict[uuid.UUID, int] = {}
    for attempt, question, topic, subject in rows:
        if not attempt.is_correct:
            wrong_counts[question.id] = wrong_counts.get(question.id, 0) + 1
        if question.id not in latest_by_question:
            latest_by_question[question.id] = (
                question,
                topic,
                subject,
                attempt.is_correct,
                attempt.submitted_at,
            )

    mistakes: list[tuple[PracticeQuestion, Topic, Subject, int, object]] = []
    for q_id, (question, topic, subject, latest_correct, latest_at) in latest_by_question.items():
        if not latest_correct:
            mistakes.append((question, topic, subject, wrong_counts.get(q_id, 1), latest_at))
    return mistakes
