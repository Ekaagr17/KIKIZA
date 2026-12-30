"""HTTP routes for answer-hidden questions, stateless demo checks, and graded attempts."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.errors import ErrorResponse
from kikiza_api.db.session import get_db_session
from kikiza_api.modules.auth import service as auth_service
from kikiza_api.modules.auth.dependencies import (
    AuthenticatedContext,
    get_app_settings,
    get_client_ip,
    require_csrf_user,
    require_current_user,
    validate_same_origin,
)
from kikiza_api.modules.practice import service
from kikiza_api.modules.practice.schemas import (
    AttemptHistoryResponse,
    AttemptSubmitRequest,
    AttemptSubmitResponse,
    DemoCheckRequest,
    DemoCheckResponse,
    DifficultyLevel,
    MistakeBankResponse,
    PracticeCatalogResponse,
    PracticeQuestionListResponse,
)

router = APIRouter(tags=["practice"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


@router.get(
    "/topics/{topic_slug}/questions",
    response_model=PracticeQuestionListResponse,
    responses={404: {"model": ErrorResponse, "description": "Topic not found"}},
    summary="List published practice questions for a topic (answers omitted)",
)
async def list_topic_questions(topic_slug: str, session: DbSession) -> PracticeQuestionListResponse:
    try:
        return await service.get_topic_questions(session, topic_slug)
    except service.QuestionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/practice/check",
    response_model=DemoCheckResponse,
    responses={
        403: {"model": ErrorResponse, "description": "Origin rejected"},
        404: {"model": ErrorResponse, "description": "Question not found"},
        422: {"model": ErrorResponse, "description": "Option index out of bounds"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
    summary="Statelessly check an answer for unauthenticated local demo mode",
)
async def check_demo_practice_answer(
    payload: DemoCheckRequest,
    request: Request,
    session: DbSession,
) -> DemoCheckResponse:
    validate_same_origin(request)
    settings = get_app_settings(request)
    try:
        await auth_service.enforce_rate_limit(
            session,
            scope="practice_check_ip",
            identifier=get_client_ip(request),
            max_attempts=settings.kikiza_rl_practice_check_ip_max,
            window_seconds=settings.kikiza_rl_practice_check_window_seconds,
        )
        return await service.check_demo_answer(
            session,
            question_id=payload.question_id,
            selected_option_index=payload.selected_option_index,
            selected_option_indices=payload.selected_option_indices,
            submitted_numerical=payload.submitted_numerical,
        )
    except auth_service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except service.QuestionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except service.OptionOutOfRangeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc


@router.post(
    "/questions/{question_id}/attempts",
    response_model=AttemptSubmitResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Question not found"},
        422: {"model": ErrorResponse, "description": "Option index out of bounds"},
    },
    summary="Submit a graded practice attempt for the signed-in student",
)
async def submit_attempt(
    question_id: uuid.UUID,
    payload: AttemptSubmitRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> AttemptSubmitResponse:
    try:
        return await service.submit_authenticated_attempt(
            session,
            user_id=ctx.user.id,
            question_id=question_id,
            selected_option_index=payload.selected_option_index,
            selected_option_indices=payload.selected_option_indices,
            submitted_numerical=payload.submitted_numerical,
        )
    except service.QuestionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except service.OptionOutOfRangeError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc


@router.get(
    "/me/attempts",
    response_model=AttemptHistoryResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List the signed-in student's practice attempt history",
)
async def list_my_attempts(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
    topic_slug: Annotated[str | None, Query(max_length=120)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AttemptHistoryResponse:
    return await service.get_my_attempts(
        session,
        user_id=ctx.user.id,
        topic_slug=topic_slug,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/practice/questions",
    response_model=PracticeCatalogResponse,
    summary="Filterable published practice question bank (answers omitted)",
)
async def list_practice_catalog(
    session: DbSession,
    difficulty: Annotated[DifficultyLevel | None, Query()] = None,
    topic_slug: Annotated[str | None, Query(max_length=120)] = None,
    subject_slug: Annotated[str | None, Query(max_length=120)] = None,
    specialization: Annotated[str | None, Query(max_length=80)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PracticeCatalogResponse:
    return await service.get_practice_catalog(
        session,
        difficulty=difficulty,
        topic_slug=topic_slug,
        subject_slug=subject_slug,
        specialization_slug=specialization,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/me/mistakes",
    response_model=MistakeBankResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List questions whose latest attempt by the signed-in student was incorrect",
)
async def list_my_mistakes(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> MistakeBankResponse:
    return await service.get_my_mistakes(session, user_id=ctx.user.id)
