"""HTTP routes for published assessments, timed sessions, and server-side submission."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.errors import ErrorResponse
from praxis_api.db.session import get_db_session
from praxis_api.modules.assessments import service
from praxis_api.modules.assessments.schemas import (
    AssessmentDetailResponse,
    AssessmentListResponse,
    AssessmentSessionDetailResponse,
    AssessmentSessionListResponse,
    AssessmentSessionStartResponse,
    AssessmentSubmitRequest,
    AssessmentSubmitResponse,
)
from praxis_api.modules.auth.dependencies import (
    AuthenticatedContext,
    require_csrf_user,
    require_current_user,
)

router = APIRouter(prefix="/assessments", tags=["assessments"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


@router.get(
    "",
    response_model=AssessmentListResponse,
    summary="List published assessments (no answer keys)",
)
async def list_assessments(session: DbSession) -> AssessmentListResponse:
    return await service.list_published_assessments(session)


@router.get(
    "/sessions/me",
    response_model=AssessmentSessionListResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List signed-in student's own assessment session history",
)
async def list_my_assessment_sessions(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> AssessmentSessionListResponse:
    return await service.list_my_sessions(session, user_id=ctx.user.id)


@router.get(
    "/sessions/{session_id}",
    response_model=AssessmentSessionDetailResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        404: {"model": ErrorResponse, "description": "Session not found"},
    },
    summary="Fetch a student-owned assessment session (explanations hidden while in progress)",
)
async def get_my_assessment_session(
    session_id: uuid.UUID,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> AssessmentSessionDetailResponse:
    try:
        return await service.get_my_session(
            session,
            user_id=ctx.user.id,
            session_id=session_id,
        )
    except service.AssessmentSessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/sessions/{session_id}/submit",
    response_model=AssessmentSubmitResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Session not found"},
        409: {"model": ErrorResponse, "description": "Session already submitted"},
        422: {"model": ErrorResponse, "description": "Invalid answer payload"},
    },
    summary="Submit and grade a student-owned assessment session server-side",
)
async def submit_my_assessment_session(
    session_id: uuid.UUID,
    payload: AssessmentSubmitRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> AssessmentSubmitResponse:
    try:
        return await service.submit_assessment_session(
            session,
            user_id=ctx.user.id,
            session_id=session_id,
            payload=payload,
        )
    except service.AssessmentSessionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except service.AssessmentSessionConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except service.InvalidAssessmentAnswerError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.get(
    "/{slug}",
    response_model=AssessmentDetailResponse,
    responses={404: {"model": ErrorResponse, "description": "Assessment not found"}},
    summary="Get published assessment details and answer-hidden questions",
)
async def get_assessment(
    slug: str,
    session: DbSession,
) -> AssessmentDetailResponse:
    try:
        return await service.get_published_assessment(session, slug=slug)
    except service.AssessmentNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/{slug}/sessions",
    response_model=AssessmentSessionStartResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Assessment not found"},
    },
    summary="Start a timed session for a published assessment",
)
async def start_assessment(
    slug: str,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> AssessmentSessionStartResponse:
    try:
        return await service.start_assessment_session(
            session,
            user_id=ctx.user.id,
            slug=slug,
        )
    except service.AssessmentNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
