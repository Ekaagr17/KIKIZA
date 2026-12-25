"""Database read helpers for admin operational and curriculum-review oversight."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.config import Settings
from praxis_api.modules.admin.schemas import (
    AdminCurriculumReviewItem,
    AdminCurriculumReviewListResponse,
    AdminOverviewResponse,
    AdminWorkerStatusItem,
    AdminWorkerStatusResponse,
)
from praxis_api.modules.auth.models import User
from praxis_api.modules.curriculum.models import CurriculumReviewEvent, Subject, Topic
from praxis_api.modules.execution.models import ExecutionJob, WorkerHeartbeat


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
