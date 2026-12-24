"""Authenticated student HTTP & SSE routes for PRAXIS LIVE execution jobs."""

import asyncio
import json
import time
import uuid
from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.errors import ErrorResponse
from praxis_api.db.session import get_db_session, get_session_factory
from praxis_api.modules.auth import service as auth_service
from praxis_api.modules.auth.dependencies import (
    AuthenticatedContext,
    get_app_settings,
    require_csrf_user,
    require_current_user,
)
from praxis_api.modules.execution import repository, service
from praxis_api.modules.execution.events import ExecutionEventBroker
from praxis_api.modules.execution.models import TERMINAL_JOB_STATUSES
from praxis_api.modules.execution.schemas import (
    CreateExecutionJobRequest,
    ExecutionJobAccepted,
    ExecutionJobDetail,
)

router = APIRouter(prefix="/execution", tags=["execution"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


def _get_broker(request: Request) -> ExecutionEventBroker:
    broker: ExecutionEventBroker = request.app.state.execution_broker
    return broker


_MAX_BIGINT = 9_223_372_036_854_775_807


def _parse_last_event_id(raw: str | None) -> int:
    if raw is None:
        return 0
    try:
        val = int(raw.strip())
        if 0 <= val <= _MAX_BIGINT:
            return val
        return 0
    except ValueError:
        return 0


@router.post(
    "/jobs",
    response_model=ExecutionJobAccepted,
    status_code=status.HTTP_202_ACCEPTED,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        429: {"model": ErrorResponse, "description": "Rate or concurrency limit exceeded"},
        503: {"model": ErrorResponse, "description": "Execution disabled"},
    },
    summary="Submit a Python execution/trace job (authenticated students only)",
)
async def create_execution_job(
    payload: CreateExecutionJobRequest,
    request: Request,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> ExecutionJobAccepted:
    settings = get_app_settings(request)
    try:
        await auth_service.enforce_rate_limit(
            session,
            scope="exec_user",
            identifier=str(ctx.user.id),
            max_attempts=settings.praxis_exec_rate_limit_per_min,
            window_seconds=60,
        )
        accepted = await service.enqueue_student_job(
            session,
            user_id=ctx.user.id,
            language=payload.language,
            mode=payload.mode,
            source_code=payload.source_code,
            stdin_text=payload.stdin_text,
            topic_id=payload.topic_id,
            settings=settings,
        )
    except auth_service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except service.ExecutionDisabledError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    except service.ExecutionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except service.ExecutionConcurrencyLimitError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc

    _get_broker(request).notify_local(accepted.job_id)
    return accepted


@router.get(
    "/jobs/{job_id}",
    response_model=ExecutionJobDetail,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        404: {"model": ErrorResponse, "description": "Job not found"},
    },
    summary="Fetch final or current state of a student-owned execution job",
)
async def get_execution_job(
    job_id: uuid.UUID,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> ExecutionJobDetail:
    try:
        job = await service.get_owned_job(session, job_id=job_id, user_id=ctx.user.id)
    except service.ExecutionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return service.to_job_detail(job)


@router.post(
    "/jobs/{job_id}/cancel",
    response_model=ExecutionJobDetail,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        404: {"model": ErrorResponse, "description": "Job not found"},
    },
    summary="Request cancellation of a student-owned execution job",
)
async def cancel_execution_job(
    job_id: uuid.UUID,
    request: Request,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> ExecutionJobDetail:
    try:
        detail = await service.cancel_owned_job(session, job_id=job_id, user_id=ctx.user.id)
    except service.ExecutionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    _get_broker(request).notify_local(job_id)
    return detail


@router.get(
    "/jobs/{job_id}/events",
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        404: {"model": ErrorResponse, "description": "Job not found"},
        429: {"model": ErrorResponse, "description": "Too many concurrent SSE streams"},
    },
    summary="Stream durable SSE status & trace updates for a student-owned execution job",
)
async def stream_execution_job_events(
    job_id: uuid.UUID,
    request: Request,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> StreamingResponse:
    settings = get_app_settings(request)
    try:
        await service.get_owned_job(session, job_id=job_id, user_id=ctx.user.id)
    except service.ExecutionNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    broker = _get_broker(request)
    if not broker.try_acquire_user_stream(ctx.user.id, settings.praxis_exec_max_sse_per_user):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many active execution event streams",
        )

    last_event_id = _parse_last_event_id(request.headers.get("Last-Event-ID"))

    async def event_generator() -> AsyncGenerator[str]:
        session_factory = get_session_factory() or request.app.state.session_factory
        wakeup = broker.subscribe(job_id)
        cursor = last_event_id
        deadline = time.monotonic() + settings.praxis_exec_sse_max_seconds
        try:
            yield "retry: 1500\n\n"
            while time.monotonic() < deadline:
                if await request.is_disconnected():
                    break

                # Clear wakeup BEFORE querying durable history so mid-query commits never stall.
                wakeup.clear()

                # Replay durable event rows committed after cursor.
                async with session_factory() as db:
                    rows = await repository.list_job_events_after(
                        db, job_id=job_id, after_event_id=cursor, limit=50
                    )
                    job = await repository.get_user_job(db, job_id=job_id, user_id=ctx.user.id)

                saw_terminal = False
                for ev in rows:
                    cursor = ev.id
                    data = json.dumps(ev.payload_json)
                    yield f"id: {ev.id}\nevent: {ev.event_type}\ndata: {data}\n\n"
                    if ev.event_type == "terminal":
                        saw_terminal = True

                if saw_terminal or job is None or job.status in TERMINAL_JOB_STATUSES:
                    break

                if len(rows) == 50:
                    continue

                wait_timeout = min(
                    settings.praxis_exec_sse_heartbeat_seconds,
                    max(0.2, deadline - time.monotonic()),
                )
                try:
                    await asyncio.wait_for(wakeup.wait(), timeout=wait_timeout)
                except TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            broker.unsubscribe(job_id, wakeup)
            broker.release_user_stream(ctx.user.id)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream; charset=utf-8",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
