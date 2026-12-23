"""PostgreSQL repository layer for student-visible questions and attempt logs."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.modules.curriculum.models import Semester, Subject, Topic, Unit
from praxis_api.modules.practice.models import PracticeQuestion, QuestionAttempt


async def list_student_visible_questions_for_topic(
    session: AsyncSession, topic_id: uuid.UUID
) -> list[PracticeQuestion]:
    stmt = (
        select(PracticeQuestion)
        .where(
            PracticeQuestion.topic_id == topic_id,
            PracticeQuestion.status == "published",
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
            PracticeQuestion.status == "published",
            PracticeQuestion.origin_kind != "ai_draft",
            Semester.curriculum_version_id == curriculum_version_id,
            Topic.status == "approved",
            Unit.status == "approved",
            Subject.status == "approved",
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
) -> QuestionAttempt:
    attempt = QuestionAttempt(
        user_id=user_id,
        question_id=question_id,
        selected_option_index=selected_option_index,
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
