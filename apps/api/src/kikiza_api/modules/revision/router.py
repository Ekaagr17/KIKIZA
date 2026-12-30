"""Authenticated HTTP routes for SM-2 spaced revision and the grounded AI tutor."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.errors import ErrorResponse
from kikiza_api.db.session import get_db_session
from kikiza_api.modules.auth.dependencies import (
    AuthenticatedContext,
    require_csrf_user,
    require_current_user,
)
from kikiza_api.modules.revision import service
from kikiza_api.modules.revision.schemas import (
    CreateRevisionCardRequest,
    ReviewCardRequest,
    ReviewCardResponse,
    ReviewHistoryResponse,
    RevisionCardListResponse,
    RevisionCardResponse,
    TutorQuestionRequest,
    TutorQuestionResponse,
)

router = APIRouter(tags=["revision-ai"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


@router.get(
    "/revision/cards",
    response_model=RevisionCardListResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List shared published curriculum flashcards and the signed-in student's own cards",
)
async def list_revision_cards(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
    topic_slug: Annotated[str | None, Query(min_length=1, max_length=120)] = None,
) -> RevisionCardListResponse:
    return await service.list_cards(session, user_id=ctx.user.id, topic_slug=topic_slug)


@router.get(
    "/revision/due",
    response_model=RevisionCardListResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List revision flashcards currently due for review (including unreviewed cards)",
)
async def list_due_revision_cards(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
    topic_slug: Annotated[str | None, Query(min_length=1, max_length=120)] = None,
) -> RevisionCardListResponse:
    return await service.list_due_cards(session, user_id=ctx.user.id, topic_slug=topic_slug)


@router.post(
    "/revision/cards",
    response_model=RevisionCardResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Create a personal flashcard owned by the signed-in student",
)
async def create_revision_card(
    payload: CreateRevisionCardRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> RevisionCardResponse:
    try:
        return await service.create_personal_card(session, user_id=ctx.user.id, payload=payload)
    except service.RevisionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/revision/cards/{card_id}/review",
    response_model=ReviewCardResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Revision card not found"},
    },
    summary="Submit an SM-2 recall quality rating (0..5) and append an immutable review log",
)
async def review_revision_card(
    card_id: uuid.UUID,
    payload: ReviewCardRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> ReviewCardResponse:
    try:
        return await service.review_card(
            session,
            user_id=ctx.user.id,
            card_id=card_id,
            quality=payload.quality,
        )
    except service.RevisionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/revision/reviews",
    response_model=ReviewHistoryResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List immutable SM-2 review history for the signed-in student",
)
async def list_revision_reviews(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> ReviewHistoryResponse:
    return await service.list_review_history(session, user_id=ctx.user.id, limit=limit)


@router.post(
    "/ai/tutor",
    response_model=TutorQuestionResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Ask the grounded Socratic AI tutor (optional Gemini LLM or offline fallback)",
)
async def ask_ai_tutor(
    payload: TutorQuestionRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> TutorQuestionResponse:
    try:
        return await service.ask_grounded_tutor(session, user_id=ctx.user.id, payload=payload)
    except service.RevisionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
