"""Strictly RBAC-gated admin routes (`role == 'admin'`)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.errors import ErrorResponse
from kikiza_api.db.session import get_db_session
from kikiza_api.modules.admin import service
from kikiza_api.modules.admin.schemas import (
    AcademicReviewStatus,
    AdminAcademicReviewQueueItem,
    AdminAcademicReviewQueueResponse,
    AdminCurriculumReviewItem,
    AdminCurriculumReviewListResponse,
    AdminCurriculumTopicListResponse,
    AdminIssueReportItem,
    AdminIssueReportListResponse,
    AdminOverviewResponse,
    AdminUpdateAcademicReviewRequest,
    AdminUpdateIssueReportRequest,
    AdminUpdateTopicStatusRequest,
    AdminUpdateUserStatusRequest,
    AdminUserItem,
    AdminUserListResponse,
    AdminWorkerStatusResponse,
    IssueReportStatus,
    TopicReviewStatus,
)
from kikiza_api.modules.auth.dependencies import (
    AuthenticatedContext,
    get_app_settings,
    require_csrf_user,
    require_current_user,
)

router = APIRouter(prefix="/admin", tags=["admin"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


def require_admin_user(
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> AuthenticatedContext:
    """Fail closed with HTTP 403 for any non-admin role (students never see admin data)."""
    if ctx.user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required",
        )
    return ctx


def require_admin_csrf_user(
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> AuthenticatedContext:
    """Fail closed with HTTP 403 for non-admin mutations and missing CSRF tokens."""
    if ctx.user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required",
        )
    return ctx


@router.get(
    "/overview",
    response_model=AdminOverviewResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role required"},
    },
    summary="High-level operational, curriculum, and worker metrics (admin only)",
)
async def admin_overview(
    request: Request,
    session: DbSession,
    _admin: Annotated[AuthenticatedContext, Depends(require_admin_user)],
) -> AdminOverviewResponse:
    return await service.get_admin_overview(session, settings=get_app_settings(request))


@router.get(
    "/curriculum/reviews",
    response_model=AdminCurriculumReviewListResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role required"},
    },
    summary="Inspect append-only curriculum review audit history (admin only)",
)
async def admin_curriculum_reviews(
    session: DbSession,
    _admin: Annotated[AuthenticatedContext, Depends(require_admin_user)],
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AdminCurriculumReviewListResponse:
    return await service.list_curriculum_reviews(session, limit=limit, offset=offset)


@router.get(
    "/workers",
    response_model=AdminWorkerStatusResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role required"},
    },
    summary="Inspect execution safety gates, queue counts, and worker heartbeats (admin only)",
)
async def admin_workers(
    request: Request,
    session: DbSession,
    _admin: Annotated[AuthenticatedContext, Depends(require_admin_user)],
) -> AdminWorkerStatusResponse:
    return await service.get_worker_status(session, settings=get_app_settings(request))


@router.get(
    "/users",
    response_model=AdminUserListResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role required"},
    },
    summary="List registered accounts for admin user management (admin only)",
)
async def admin_list_users(
    session: DbSession,
    _admin: Annotated[AuthenticatedContext, Depends(require_admin_user)],
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AdminUserListResponse:
    return await service.list_users(session, limit=limit, offset=offset)


@router.patch(
    "/users/{user_id}/status",
    response_model=AdminUserItem,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role or CSRF check failed"},
        404: {"model": ErrorResponse, "description": "User not found"},
        409: {"model": ErrorResponse, "description": "Cannot deactivate self"},
    },
    summary="Activate or deactivate a user account (admin + CSRF only)",
)
async def admin_update_user_status(
    user_id: uuid.UUID,
    payload: AdminUpdateUserStatusRequest,
    session: DbSession,
    admin: Annotated[AuthenticatedContext, Depends(require_admin_csrf_user)],
) -> AdminUserItem:
    try:
        return await service.set_user_active_status(
            session,
            acting_admin_id=admin.user.id,
            target_user_id=user_id,
            is_active=payload.is_active,
        )
    except service.AdminNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except service.AdminConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get(
    "/curriculum/topics",
    response_model=AdminCurriculumTopicListResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role required"},
    },
    summary="List curriculum topics for content governance (admin only)",
)
async def admin_list_curriculum_topics(
    session: DbSession,
    _admin: Annotated[AuthenticatedContext, Depends(require_admin_user)],
    status_filter: Annotated[TopicReviewStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AdminCurriculumTopicListResponse:
    return await service.list_curriculum_topics(
        session, status_filter=status_filter, limit=limit, offset=offset
    )


@router.patch(
    "/curriculum/topics/{topic_id}/status",
    response_model=AdminCurriculumReviewItem,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role or CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Transition topic review status with append-only audit log (admin + CSRF only)",
)
async def admin_update_topic_status(
    topic_id: uuid.UUID,
    payload: AdminUpdateTopicStatusRequest,
    session: DbSession,
    admin: Annotated[AuthenticatedContext, Depends(require_admin_csrf_user)],
) -> AdminCurriculumReviewItem:
    try:
        return await service.update_topic_status_with_audit(
            session,
            topic_id=topic_id,
            to_status=payload.to_status,
            note=payload.note,
            reviewer_label=f"admin:{admin.user.display_name}",
        )
    except service.AdminNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/issue-reports",
    response_model=AdminIssueReportListResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role required"},
    },
    summary="List student-submitted content issue reports (admin only)",
)
async def admin_list_issue_reports(
    session: DbSession,
    _admin: Annotated[AuthenticatedContext, Depends(require_admin_user)],
    status_filter: Annotated[IssueReportStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AdminIssueReportListResponse:
    return await service.list_issue_reports(
        session, status_filter=status_filter, limit=limit, offset=offset
    )


@router.patch(
    "/issue-reports/{report_id}",
    response_model=AdminIssueReportItem,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role or CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Issue report not found"},
    },
    summary="Update a content issue report status (admin + CSRF only)",
)
async def admin_update_issue_report(
    report_id: uuid.UUID,
    payload: AdminUpdateIssueReportRequest,
    session: DbSession,
    _admin: Annotated[AuthenticatedContext, Depends(require_admin_csrf_user)],
) -> AdminIssueReportItem:
    try:
        return await service.update_issue_report_status(
            session,
            report_id=report_id,
            to_status=payload.status,
            reviewer_note=payload.reviewer_note,
        )
    except service.AdminNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/academic-review-queue",
    response_model=AdminAcademicReviewQueueResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role required"},
    },
    summary="List items in the persisted Academic Review Queue (admin only)",
)
async def admin_list_academic_review_queue(
    session: DbSession,
    _admin: Annotated[AuthenticatedContext, Depends(require_admin_user)],
    status_filter: Annotated[AcademicReviewStatus | None, Query(alias="status")] = None,
    subject_code: Annotated[str | None, Query(max_length=32)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AdminAcademicReviewQueueResponse:
    return await service.list_academic_review_queue(
        session,
        status_filter=status_filter,
        subject_code=subject_code,
        limit=limit,
        offset=offset,
    )


@router.patch(
    "/academic-review-queue/{item_id}",
    response_model=AdminAcademicReviewQueueItem,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "Admin role or CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Academic review item not found"},
    },
    summary="Record an auditable reviewer decision on an Academic Review Queue item (admin + CSRF)",
)
async def admin_update_academic_review_item(
    item_id: uuid.UUID,
    payload: AdminUpdateAcademicReviewRequest,
    session: DbSession,
    admin: Annotated[AuthenticatedContext, Depends(require_admin_csrf_user)],
) -> AdminAcademicReviewQueueItem:
    try:
        return await service.update_academic_review_item(
            session,
            item_id=item_id,
            acting_admin_id=admin.user.id,
            review_status=payload.review_status,
            reviewer_note=payload.reviewer_note,
        )
    except service.AdminNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
