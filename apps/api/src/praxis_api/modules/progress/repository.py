"""PostgreSQL repository layer strictly scoped by authenticated ``user_id``."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.modules.curriculum.models import Semester, Subject, Topic, Unit
from praxis_api.modules.practice.models import PracticeQuestion, QuestionAttempt
from praxis_api.modules.progress.models import StudentTopicProgress


async def mark_topic_in_progress_if_unset(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_id: uuid.UUID,
) -> None:
    """Create an in_progress row on first attempt without downgrading completed status."""
    existing = (
        await session.execute(
            select(StudentTopicProgress).where(
                StudentTopicProgress.user_id == user_id,
                StudentTopicProgress.topic_id == topic_id,
            )
        )
    ).scalar_one_or_none()
    now = datetime.now(UTC)
    if existing is None:
        session.add(
            StudentTopicProgress(
                user_id=user_id,
                topic_id=topic_id,
                status="in_progress",
                completed_at=None,
                last_viewed_at=now,
            )
        )
        await session.flush()
    else:
        existing.last_viewed_at = now
        if existing.status == "not_started":
            existing.status = "in_progress"
        await session.flush()


async def upsert_topic_progress(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_id: uuid.UUID,
    status: str,
) -> StudentTopicProgress:
    now = datetime.now(UTC)
    completed_at = now if status == "completed" else None

    row = (
        await session.execute(
            select(StudentTopicProgress).where(
                StudentTopicProgress.user_id == user_id,
                StudentTopicProgress.topic_id == topic_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        row = StudentTopicProgress(
            user_id=user_id,
            topic_id=topic_id,
            status=status,
            completed_at=completed_at,
            last_viewed_at=now,
        )
        session.add(row)
    else:
        row.status = status
        row.completed_at = completed_at
        row.last_viewed_at = now
    await session.flush()
    return row


async def get_user_topic_progress(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_id: uuid.UUID,
) -> tuple[StudentTopicProgress | None, int, int]:
    row = (
        await session.execute(
            select(StudentTopicProgress).where(
                StudentTopicProgress.user_id == user_id,
                StudentTopicProgress.topic_id == topic_id,
            )
        )
    ).scalar_one_or_none()

    stats_row = (
        await session.execute(
            select(
                func.count(QuestionAttempt.id),
                func.coalesce(
                    func.sum(case((QuestionAttempt.is_correct.is_(True), 1), else_=0)), 0
                ),
            )
            .join(PracticeQuestion, PracticeQuestion.id == QuestionAttempt.question_id)
            .where(
                QuestionAttempt.user_id == user_id,
                PracticeQuestion.topic_id == topic_id,
            )
        )
    ).one()
    return row, int(stats_row[0]), int(stats_row[1])


async def get_user_progress_overview(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    curriculum_version_id: uuid.UUID,
) -> tuple[int, list[tuple[StudentTopicProgress, Topic, Subject, Semester]], int, int]:
    total_topics_stmt = (
        select(func.count(Topic.id))
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(
            Semester.curriculum_version_id == curriculum_version_id,
            Topic.status == "approved",
            Unit.status == "approved",
            Subject.status == "approved",
        )
    )
    total_approved = int((await session.execute(total_topics_stmt)).scalar_one())

    progress_stmt = (
        select(StudentTopicProgress, Topic, Subject, Semester)
        .join(Topic, Topic.id == StudentTopicProgress.topic_id)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(
            StudentTopicProgress.user_id == user_id,
            Semester.curriculum_version_id == curriculum_version_id,
            Topic.status == "approved",
            Unit.status == "approved",
            Subject.status == "approved",
        )
        .order_by(StudentTopicProgress.last_viewed_at.desc())
    )
    rows = [(r[0], r[1], r[2], r[3]) for r in (await session.execute(progress_stmt)).all()]

    stats_row = (
        await session.execute(
            select(
                func.count(QuestionAttempt.id),
                func.coalesce(
                    func.sum(case((QuestionAttempt.is_correct.is_(True), 1), else_=0)), 0
                ),
            ).where(QuestionAttempt.user_id == user_id)
        )
    ).one()
    return total_approved, rows, int(stats_row[0]), int(stats_row[1])
