"""Authenticated HTTP routes for student-owned topic progress."""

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
from kikiza_api.modules.progress import service
from kikiza_api.modules.progress.schemas import (
    BookmarkListResponse,
    ContentIssueCreateRequest,
    ContentIssueResponse,
    NoteDeleteResponse,
    NoteSearchResponse,
    ReadingPositionRequest,
    ReadingPositionResponse,
    SingleTopicProgressResponse,
    StudentAnalyticsResponse,
    StudentProgressSummaryResponse,
    TopicBookmarkStateResponse,
    TopicNoteResponse,
    TopicNoteUpsertRequest,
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


@router.get(
    "/bookmarks",
    response_model=BookmarkListResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List signed-in student's bookmarked topics",
)
async def list_bookmarks(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> BookmarkListResponse:
    return await service.get_bookmarks(session, user_id=ctx.user.id)


@router.get(
    "/topics/{topic_slug}/bookmark",
    response_model=TopicBookmarkStateResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Check whether the signed-in student bookmarked a topic",
)
async def get_topic_bookmark(
    topic_slug: str,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> TopicBookmarkStateResponse:
    try:
        return await service.get_topic_bookmark_state(
            session, user_id=ctx.user.id, topic_slug=topic_slug
        )
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.put(
    "/topics/{topic_slug}/bookmark",
    response_model=TopicBookmarkStateResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Bookmark a topic for the signed-in student",
)
async def add_topic_bookmark(
    topic_slug: str,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> TopicBookmarkStateResponse:
    try:
        return await service.set_topic_bookmark(
            session, user_id=ctx.user.id, topic_slug=topic_slug, bookmarked=True
        )
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.delete(
    "/topics/{topic_slug}/bookmark",
    response_model=TopicBookmarkStateResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Remove a topic bookmark for the signed-in student",
)
async def delete_topic_bookmark(
    topic_slug: str,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> TopicBookmarkStateResponse:
    try:
        return await service.set_topic_bookmark(
            session, user_id=ctx.user.id, topic_slug=topic_slug, bookmarked=False
        )
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/topics/{topic_slug}/note",
    response_model=TopicNoteResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Get signed-in student's private note for a topic",
)
async def get_topic_note(
    topic_slug: str,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> TopicNoteResponse:
    try:
        return await service.get_topic_note(session, user_id=ctx.user.id, topic_slug=topic_slug)
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.put(
    "/topics/{topic_slug}/note",
    response_model=TopicNoteResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Create or update signed-in student's private note for a topic",
)
async def upsert_topic_note(
    topic_slug: str,
    payload: TopicNoteUpsertRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> TopicNoteResponse:
    try:
        return await service.save_topic_note(
            session,
            user_id=ctx.user.id,
            topic_slug=topic_slug,
            body_markdown=payload.body_markdown,
        )
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.delete(
    "/topics/{topic_slug}/note",
    response_model=NoteDeleteResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Delete signed-in student's private note for a topic",
)
async def delete_topic_note(
    topic_slug: str,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> NoteDeleteResponse:
    try:
        return await service.delete_topic_note(session, user_id=ctx.user.id, topic_slug=topic_slug)
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/notes",
    response_model=NoteSearchResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="Search signed-in student's private notes across topics",
)
async def search_notes(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
    q: Annotated[str | None, Query(max_length=120)] = None,
) -> NoteSearchResponse:
    return await service.search_my_notes(session, user_id=ctx.user.id, query=q)


@router.put(
    "/topics/{topic_slug}/reading-position",
    response_model=ReadingPositionResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Persist reading scroll progress (0..100%) for a lesson topic",
)
async def update_reading_position(
    topic_slug: str,
    payload: ReadingPositionRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> ReadingPositionResponse:
    try:
        return await service.save_reading_position(
            session,
            user_id=ctx.user.id,
            topic_slug=topic_slug,
            scroll_pct=payload.scroll_pct,
        )
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get(
    "/analytics",
    response_model=StudentAnalyticsResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="Persisted student analytics across semesters, subjects, assessments, and revision",
)
async def get_student_analytics(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> StudentAnalyticsResponse:
    return await service.get_student_analytics(session, user_id=ctx.user.id)


@router.post(
    "/topics/{topic_slug}/report-issue",
    response_model=ContentIssueResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Topic not found"},
    },
    summary="Report a content issue on a topic for admin review",
)
async def report_topic_issue(
    topic_slug: str,
    payload: ContentIssueCreateRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> ContentIssueResponse:
    try:
        return await service.report_topic_issue(
            session,
            user_id=ctx.user.id,
            topic_slug=topic_slug,
            category=payload.category,
            description=payload.description,
        )
    except service.ProgressTopicNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
