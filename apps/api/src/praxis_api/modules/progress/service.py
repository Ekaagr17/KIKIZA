"""Service orchestration for authenticated student topic progress."""

import uuid
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.modules.curriculum import repository as curriculum_repo
from praxis_api.modules.gamification import service as gamification_service
from praxis_api.modules.progress import repository
from praxis_api.modules.progress.schemas import (
    ProgressStatus,
    SingleTopicProgressResponse,
    StudentProgressSummaryResponse,
    TopicProgressItem,
)


class ProgressTopicNotFoundError(LookupError):
    """Raised when an approved topic does not exist."""


async def get_progress_summary(
    session: AsyncSession, *, user_id: uuid.UUID
) -> StudentProgressSummaryResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        return StudentProgressSummaryResponse(
            total_approved_topics=0,
            completed_topics=0,
            in_progress_topics=0,
            total_attempts=0,
            correct_attempts=0,
            items=[],
        )

    (
        total_approved,
        rows,
        total_attempts,
        correct_attempts,
    ) = await repository.get_user_progress_overview(
        session, user_id=user_id, curriculum_version_id=version.id
    )
    items = [
        TopicProgressItem(
            topic_id=prog.topic_id,
            topic_slug=topic.slug,
            topic_title=topic.title,
            subject_slug=subject.slug,
            subject_title=subject.title,
            semester_number=semester.semester_number,
            status=cast(ProgressStatus, prog.status),
            completed_at=prog.completed_at,
            last_viewed_at=prog.last_viewed_at,
        )
        for prog, topic, subject, semester in rows
    ]
    completed = sum(1 for item in items if item.status == "completed")
    in_progress = sum(1 for item in items if item.status == "in_progress")
    return StudentProgressSummaryResponse(
        total_approved_topics=total_approved,
        completed_topics=completed,
        in_progress_topics=in_progress,
        total_attempts=total_attempts,
        correct_attempts=correct_attempts,
        items=items,
    )


async def get_single_topic_progress(
    session: AsyncSession, *, user_id: uuid.UUID, topic_slug: str
) -> SingleTopicProgressResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise ProgressTopicNotFoundError("No approved curriculum version is available")

    found = await curriculum_repo.get_approved_topic_context(session, version.id, topic_slug)
    if found is None:
        raise ProgressTopicNotFoundError("Topic not found")

    topic, _, _, _ = found
    row, attempt_count, correct_count = await repository.get_user_topic_progress(
        session, user_id=user_id, topic_id=topic.id
    )
    if row is None:
        return SingleTopicProgressResponse(
            topic_slug=topic.slug,
            status="not_started",
            completed_at=None,
            last_viewed_at=None,
            attempt_count=attempt_count,
            correct_count=correct_count,
        )
    return SingleTopicProgressResponse(
        topic_slug=topic.slug,
        status=cast(ProgressStatus, row.status),
        completed_at=row.completed_at,
        last_viewed_at=row.last_viewed_at,
        attempt_count=attempt_count,
        correct_count=correct_count,
    )


async def set_topic_progress(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_slug: str,
    status: ProgressStatus,
) -> SingleTopicProgressResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise ProgressTopicNotFoundError("No approved curriculum version is available")

    found = await curriculum_repo.get_approved_topic_context(session, version.id, topic_slug)
    if found is None:
        raise ProgressTopicNotFoundError("Topic not found")

    topic, _, _, _ = found
    row = await repository.upsert_topic_progress(
        session, user_id=user_id, topic_id=topic.id, status=status
    )
    if status == "completed":
        await gamification_service.award_xp_event(
            session,
            user_id=user_id,
            source_type="topic_complete",
            source_ref_id=str(topic.id),
            idempotency_key=f"topic_complete:{user_id}:{topic.id}",
            base_xp=25,
        )
    await session.commit()
    _, attempt_count, correct_count = await repository.get_user_topic_progress(
        session, user_id=user_id, topic_id=topic.id
    )
    return SingleTopicProgressResponse(
        topic_slug=topic.slug,
        status=cast(ProgressStatus, row.status),
        completed_at=row.completed_at,
        last_viewed_at=row.last_viewed_at,
        attempt_count=attempt_count,
        correct_count=correct_count,
    )
