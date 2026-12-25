"""Strictly RBAC-gated admin routes (`role == 'admin'`)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.errors import ErrorResponse
from praxis_api.db.session import get_db_session
from praxis_api.modules.admin import service
from praxis_api.modules.admin.schemas import (
    AdminCurriculumReviewListResponse,
    AdminOverviewResponse,
    AdminWorkerStatusResponse,
)
from praxis_api.modules.auth.dependencies import (
    AuthenticatedContext,
    get_app_settings,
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
