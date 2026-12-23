"""Authenticated HTTP routes for student-owned topic progress."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.errors import ErrorResponse
from praxis_api.db.session import get_db_session
from praxis_api.modules.auth.dependencies import (
    AuthenticatedContext,
    require_csrf_user,
    require_current_user,
)
from praxis_api.modules.progress import service
from praxis_api.modules.progress.schemas import (
    SingleTopicProgressResponse,
    StudentProgressSummaryResponse,
    TopicProgressUpdateRequest,
)

router = APIRouter(prefix="/me/progress", tags=["progress"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


@router.get(
    "",
    response_model=StudentProgressSummaryResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="Get signed-in student's learning progress and practice summary",
)
async def get_progress(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> StudentProgressSummaryResponse:
    return await service.get_progress_summary(session, user_id=ctx.user.id)


@router.get(
    "/topics/{topic_slug}",
    response_model=SingleTopicProgressResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Get signed-in student's progress for one topic",
)
async def get_topic_progress(
    topic_slug: str,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> SingleTopicProgressResponse:
    try:
        return await service.get_single_topic_progress(
            session, user_id=ctx.user.id, topic_slug=topic_slug
        )
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.put(
    "/topics/{topic_slug}",
    response_model=SingleTopicProgressResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Update signed-in student's progress status for one topic",
)
async def update_topic_progress(
    topic_slug: str,
    payload: TopicProgressUpdateRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> SingleTopicProgressResponse:
    try:
        return await service.set_topic_progress(
            session,
            user_id=ctx.user.id,
            topic_slug=topic_slug,
            status=payload.status,
        )
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
