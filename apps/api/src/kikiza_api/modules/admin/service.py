"""Database read helpers for admin operational and curriculum-review oversight."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.config import Settings
from kikiza_api.modules.admin.schemas import (
    AcademicReviewStatus,
    AdminAcademicReviewQueueItem,
    AdminAcademicReviewQueueResponse,
    AdminCurriculumReviewItem,
    AdminCurriculumReviewListResponse,
    AdminCurriculumTopicItem,
    AdminCurriculumTopicListResponse,
    AdminIssueReportItem,
    AdminIssueReportListResponse,
    AdminOverviewResponse,
    AdminUserItem,
    AdminUserListResponse,
    AdminWorkerStatusItem,
    AdminWorkerStatusResponse,
    IssueReportStatus,
)
from kikiza_api.modules.auth.models import User
from kikiza_api.modules.curriculum.models import (
    CurriculumReviewEvent,
    Semester,
    Subject,
    Topic,
    Unit,
)
from kikiza_api.modules.execution.models import ExecutionJob, WorkerHeartbeat


class AdminNotFoundError(LookupError):
    """Raised when a requested user or topic does not exist."""


class AdminConflictError(ValueError):
    """Raised when an admin operation violates a safety invariant."""


async def get_admin_overview(session: AsyncSession, *, settings: Settings) -> AdminOverviewResponse:
    cutoff = datetime.now(UTC) - timedelta(
        seconds=settings.kikiza_exec_worker_heartbeat_ttl_seconds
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
        execution_enabled=settings.kikiza_execution_enabled,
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
        seconds=settings.kikiza_exec_worker_heartbeat_ttl_seconds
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
        execution_enabled=settings.kikiza_execution_enabled,
        hardened_runtime_confirmed=settings.kikiza_hardened_runtime_confirmed,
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


async def list_issue_reports(
    session: AsyncSession,
    *,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> AdminIssueReportListResponse:
    from typing import cast

    from kikiza_api.modules.progress.models import ContentIssueReport

    filters = []
    if status_filter is not None:
        filters.append(ContentIssueReport.status == status_filter)
    count_stmt = select(func.count(ContentIssueReport.id)).where(*filters)
    total = int((await session.execute(count_stmt)).scalar_one())
    stmt = (
        select(ContentIssueReport, Topic, User)
        .join(Topic, Topic.id == ContentIssueReport.topic_id)
        .join(User, User.id == ContentIssueReport.user_id)
        .where(*filters)
        .order_by(ContentIssueReport.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await session.execute(stmt)).all()
    return AdminIssueReportListResponse(
        items=[
            AdminIssueReportItem(
                id=rep.id,
                topic_id=t.id,
                topic_slug=t.slug,
                topic_title=t.title,
                reporter_display_name=u.display_name,
                category=rep.category,
                description=rep.description,
                status=cast(IssueReportStatus, rep.status),
                reviewer_note=rep.reviewer_note,
                created_at=rep.created_at,
            )
            for rep, t, u in rows
        ],
        total=total,
    )


async def update_issue_report_status(
    session: AsyncSession,
    *,
    report_id: uuid.UUID,
    to_status: IssueReportStatus,
    reviewer_note: str | None,
) -> AdminIssueReportItem:
    from kikiza_api.modules.progress.models import ContentIssueReport

    row = (
        await session.execute(
            select(ContentIssueReport, Topic, User)
            .join(Topic, Topic.id == ContentIssueReport.topic_id)
            .join(User, User.id == ContentIssueReport.user_id)
            .where(ContentIssueReport.id == report_id)
            .with_for_update()
        )
    ).one_or_none()
    if row is None:
        raise AdminNotFoundError("Issue report not found")
    rep, t, u = row
    rep.status = to_status
    rep.reviewer_note = reviewer_note.strip() if reviewer_note and reviewer_note.strip() else None
    await session.flush()
    await session.commit()
    return AdminIssueReportItem(
        id=rep.id,
        topic_id=t.id,
        topic_slug=t.slug,
        topic_title=t.title,
        reporter_display_name=u.display_name,
        category=rep.category,
        description=rep.description,
        status=to_status,
        reviewer_note=rep.reviewer_note,
        created_at=rep.created_at,
    )


async def list_academic_review_queue(
    session: AsyncSession,
    *,
    status_filter: AcademicReviewStatus | None = None,
    subject_code: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> AdminAcademicReviewQueueResponse:
    from typing import cast

    from kikiza_api.modules.admin.models import AcademicReviewItem

    needs_cnt = int(
        (
            await session.execute(
                select(func.count(AcademicReviewItem.id)).where(
                    AcademicReviewItem.review_status == "needs_review"
                )
            )
        ).scalar_one()
    )
    approved_cnt = int(
        (
            await session.execute(
                select(func.count(AcademicReviewItem.id)).where(
                    AcademicReviewItem.review_status == "approved"
                )
            )
        ).scalar_one()
    )
    rejected_cnt = int(
        (
            await session.execute(
                select(func.count(AcademicReviewItem.id)).where(
                    AcademicReviewItem.review_status == "rejected"
                )
            )
        ).scalar_one()
    )

    filters = []
    if status_filter is not None:
        filters.append(AcademicReviewItem.review_status == status_filter)
    if subject_code is not None and subject_code.strip():
        filters.append(AcademicReviewItem.subject_code == subject_code.strip().upper())

    total = int(
        (
            await session.execute(select(func.count(AcademicReviewItem.id)).where(*filters))
        ).scalar_one()
    )
    rows = (
        (
            await session.execute(
                select(AcademicReviewItem)
                .where(*filters)
                .order_by(
                    AcademicReviewItem.subject_code.asc(),
                    AcademicReviewItem.unit_number.asc().nulls_last(),
                    AcademicReviewItem.item_code.asc(),
                )
                .limit(limit)
                .offset(offset)
            )
        )
        .scalars()
        .all()
    )
    return AdminAcademicReviewQueueResponse(
        items=[
            AdminAcademicReviewQueueItem(
                id=r.id,
                item_code=r.item_code,
                subject_code=r.subject_code,
                unit_number=r.unit_number,
                topic_id=r.topic_id,
                current_interpretation=r.current_interpretation,
                reason_for_uncertainty=r.reason_for_uncertainty,
                proposed_resolution=r.proposed_resolution,
                review_status=cast(AcademicReviewStatus, r.review_status),
                reviewer_note=r.reviewer_note,
                reviewed_at=r.reviewed_at,
                updated_at=r.updated_at,
            )
            for r in rows
        ],
        total=total,
        needs_review_count=needs_cnt,
        approved_count=approved_cnt,
        rejected_count=rejected_cnt,
    )


async def update_academic_review_item(
    session: AsyncSession,
    *,
    item_id: uuid.UUID,
    acting_admin_id: uuid.UUID,
    review_status: AcademicReviewStatus,
    reviewer_note: str | None,
) -> AdminAcademicReviewQueueItem:
    from datetime import UTC, datetime

    from kikiza_api.modules.admin.models import AcademicReviewItem

    row = (
        await session.execute(
            select(AcademicReviewItem).where(AcademicReviewItem.id == item_id).with_for_update()
        )
    ).scalar_one_or_none()
    if row is None:
        raise AdminNotFoundError("Academic review item not found")
    row.review_status = review_status
    row.reviewer_user_id = acting_admin_id
    row.reviewer_note = reviewer_note.strip() if reviewer_note and reviewer_note.strip() else None
    row.reviewed_at = datetime.now(UTC)
    await session.flush()
    await session.commit()
    await session.refresh(row)
    return AdminAcademicReviewQueueItem(
        id=row.id,
        item_code=row.item_code,
        subject_code=row.subject_code,
        unit_number=row.unit_number,
        topic_id=row.topic_id,
        current_interpretation=row.current_interpretation,
        reason_for_uncertainty=row.reason_for_uncertainty,
        proposed_resolution=row.proposed_resolution,
        review_status=review_status,
        reviewer_note=row.reviewer_note,
        reviewed_at=row.reviewed_at,
        updated_at=row.updated_at,
    )
