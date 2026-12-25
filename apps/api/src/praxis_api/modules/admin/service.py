"""Database read helpers for admin operational and curriculum-review oversight."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.config import Settings
from praxis_api.modules.admin.schemas import (
    AdminCurriculumReviewItem,
    AdminCurriculumReviewListResponse,
    AdminCurriculumTopicItem,
    AdminCurriculumTopicListResponse,
    AdminOverviewResponse,
    AdminUserItem,
    AdminUserListResponse,
    AdminWorkerStatusItem,
    AdminWorkerStatusResponse,
)
from praxis_api.modules.auth.models import User
from praxis_api.modules.curriculum.models import (
    CurriculumReviewEvent,
    Semester,
    Subject,
    Topic,
    Unit,
)
from praxis_api.modules.execution.models import ExecutionJob, WorkerHeartbeat


class AdminNotFoundError(LookupError):
    """Raised when a requested user or topic does not exist."""


class AdminConflictError(ValueError):
    """Raised when an admin operation violates a safety invariant."""


async def get_admin_overview(session: AsyncSession, *, settings: Settings) -> AdminOverviewResponse:
    cutoff = datetime.now(UTC) - timedelta(
        seconds=settings.praxis_exec_worker_heartbeat_ttl_seconds
    )
    total_users = int((await session.execute(select(func.count(User.id)))).scalar_one())
    active_users = int(
        (
            await session.execute(select(func.count(User.id)).where(User.is_active.is_(True)))
        ).scalar_one()
    )
    total_subjects = int((await session.execute(select(func.count(Subject.id)))).scalar_one())
    total_topics = int((await session.execute(select(func.count(Topic.id)))).scalar_one())
    published_topics = int(
        (
            await session.execute(select(func.count(Topic.id)).where(Topic.status == "approved"))
        ).scalar_one()
    )
    pending_review_topics = int(
        (
            await session.execute(
                select(func.count(Topic.id)).where(Topic.status.in_(("draft", "needs_review")))
            )
        ).scalar_one()
    )
    total_execution_jobs = int(
        (await session.execute(select(func.count(ExecutionJob.id)))).scalar_one()
    )
    active_workers = int(
        (
            await session.execute(
                select(func.count(WorkerHeartbeat.worker_id)).where(
                    WorkerHeartbeat.last_seen_at >= cutoff
                )
            )
        ).scalar_one()
    )
    return AdminOverviewResponse(
        total_users=total_users,
        active_users=active_users,
        total_subjects=total_subjects,
        total_topics=total_topics,
        published_topics=published_topics,
        pending_review_topics=pending_review_topics,
        total_execution_jobs=total_execution_jobs,
        active_workers=active_workers,
        execution_enabled=settings.praxis_execution_enabled,
    )


async def list_curriculum_reviews(
    session: AsyncSession, *, limit: int, offset: int
) -> AdminCurriculumReviewListResponse:
    total = int((await session.execute(select(func.count(CurriculumReviewEvent.id)))).scalar_one())
    stmt = (
        select(CurriculumReviewEvent)
        .order_by(CurriculumReviewEvent.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await session.execute(stmt)).scalars().all()
    items: list[AdminCurriculumReviewItem] = []
    for row in rows:
        if row.topic_id is not None:
            etype, eid = "topic", row.topic_id
        elif row.subject_id is not None:
            etype, eid = "subject", row.subject_id
        elif row.curriculum_version_id is not None:
            etype, eid = "curriculum_version", row.curriculum_version_id
        else:
            continue
        items.append(
            AdminCurriculumReviewItem(
                id=row.id,
                entity_type=etype,
                entity_id=eid,
                from_status=row.from_status,
                to_status=row.to_status,
                reviewer_label=row.reviewer_label,
                note=row.note,
                created_at=row.created_at,
            )
        )
    return AdminCurriculumReviewListResponse(items=items, total=total)


async def get_worker_status(
    session: AsyncSession, *, settings: Settings
) -> AdminWorkerStatusResponse:
    cutoff = datetime.now(UTC) - timedelta(
        seconds=settings.praxis_exec_worker_heartbeat_ttl_seconds
    )
    rows = (
        (await session.execute(select(WorkerHeartbeat).order_by(WorkerHeartbeat.worker_id.asc())))
        .scalars()
        .all()
    )
    queued = int(
        (
            await session.execute(
                select(func.count(ExecutionJob.id)).where(ExecutionJob.status == "queued")
            )
        ).scalar_one()
    )
    running = int(
        (
            await session.execute(
                select(func.count(ExecutionJob.id)).where(ExecutionJob.status == "running")
            )
        ).scalar_one()
    )
    return AdminWorkerStatusResponse(
        execution_enabled=settings.praxis_execution_enabled,
        hardened_runtime_confirmed=settings.praxis_hardened_runtime_confirmed,
        workers=[
            AdminWorkerStatusItem(
                worker_id=w.worker_id,
                runtime_kind=w.runtime_kind,
                last_seen_at=w.last_seen_at,
                is_fresh=w.last_seen_at >= cutoff,
            )
            for w in rows
        ],
        queued_jobs=queued,
        running_jobs=running,
    )


async def list_users(session: AsyncSession, *, limit: int, offset: int) -> AdminUserListResponse:
    total = int((await session.execute(select(func.count(User.id)))).scalar_one())
    rows = (
        (
            await session.execute(
                select(User).order_by(User.created_at.desc()).limit(limit).offset(offset)
            )
        )
        .scalars()
        .all()
    )
    return AdminUserListResponse(
        items=[
            AdminUserItem(
                id=u.id,
                email=u.email,
                display_name=u.display_name,
                role=u.role,
                is_active=u.is_active,
                created_at=u.created_at,
            )
            for u in rows
        ],
        total=total,
    )


async def set_user_active_status(
    session: AsyncSession,
    *,
    acting_admin_id: uuid.UUID,
    target_user_id: uuid.UUID,
    is_active: bool,
) -> AdminUserItem:
    if acting_admin_id == target_user_id and not is_active:
        raise AdminConflictError("Admins cannot deactivate their own account")
    user = (
        await session.execute(select(User).where(User.id == target_user_id).with_for_update())
    ).scalar_one_or_none()
    if user is None:
        raise AdminNotFoundError("User not found")
    user.is_active = is_active
    await session.commit()
    return AdminUserItem(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=user.role,
        is_active=user.is_active,
        created_at=user.created_at,
    )


async def list_curriculum_topics(
    session: AsyncSession,
    *,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> AdminCurriculumTopicListResponse:
    base_filters = []
    if status_filter is not None:
        base_filters.append(Topic.status == status_filter)
    total = int(
        (await session.execute(select(func.count(Topic.id)).where(*base_filters))).scalar_one()
    )
    stmt = (
        select(Topic, Subject, Semester)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(*base_filters)
        .order_by(Semester.semester_number.asc(), Subject.slug.asc(), Topic.sequence_order.asc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await session.execute(stmt)).all()
    return AdminCurriculumTopicListResponse(
        items=[
            AdminCurriculumTopicItem(
                id=t.id,
                slug=t.slug,
                title=t.title,
                subject_slug=s.slug,
                subject_title=s.title,
                semester_number=sem.semester_number,
                status=t.status,
                is_demo=t.is_demo,
                updated_at=t.updated_at,
            )
            for t, s, sem in rows
        ],
        total=total,
    )


async def update_topic_status_with_audit(
    session: AsyncSession,
    *,
    topic_id: uuid.UUID,
    to_status: str,
    note: str | None,
    reviewer_label: str,
) -> AdminCurriculumReviewItem:
    topic = (
        await session.execute(select(Topic).where(Topic.id == topic_id).with_for_update())
    ).scalar_one_or_none()
    if topic is None:
        raise AdminNotFoundError("Topic not found")
    previous_status = topic.status
    topic.status = to_status
    event = CurriculumReviewEvent(
        topic_id=topic.id,
        from_status=previous_status,
        to_status=to_status,
        reviewer_label=reviewer_label,
        note=(note.strip() if note and note.strip() else None),
    )
    session.add(event)
    await session.flush()
    await session.commit()
    return AdminCurriculumReviewItem(
        id=event.id,
        entity_type="topic",
        entity_id=topic.id,
        from_status=event.from_status,
        to_status=event.to_status,
        reviewer_label=event.reviewer_label,
        note=event.note,
        created_at=event.created_at,
    )
