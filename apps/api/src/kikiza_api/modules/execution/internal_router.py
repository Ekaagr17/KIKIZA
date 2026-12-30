"""Narrow service-authenticated internal worker channel (NOT exposed via browser proxy)."""

import hmac
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.errors import ErrorResponse
from kikiza_api.db.session import get_db_session
from kikiza_api.modules.auth.dependencies import get_app_settings
from kikiza_api.modules.execution import service
from kikiza_api.modules.execution.events import ExecutionEventBroker
from kikiza_api.modules.execution.schemas import (
    WorkerClaimRequest,
    WorkerClaimResponse,
    WorkerResultRequest,
)

internal_router = APIRouter(prefix="/internal/v1/worker", tags=["internal-worker"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


def require_worker_token(request: Request) -> None:
    """Authenticate worker coordinator using constant-time bearer token check."""
    settings = get_app_settings(request)
    configured = settings.kikiza_worker_token
    if not configured or len(configured) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Worker channel not configured",
        )
    auth_header = request.headers.get("Authorization", "")
    prefix = "Bearer "
    if not auth_header.startswith(prefix):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Worker authentication required",
        )
    supplied = auth_header[len(prefix) :]
    if not hmac.compare_digest(configured.encode("utf-8"), supplied.encode("utf-8")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid worker token",
        )


@internal_router.post(
    "/claim",
    response_model=WorkerClaimResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Invalid worker token"},
        503: {"model": ErrorResponse, "description": "Worker channel not configured"},
    },
    summary="Atomically claim next queued execution job (internal worker only)",
)
async def claim_job(
    payload: WorkerClaimRequest,
    request: Request,
    session: DbSession,
    _auth: Annotated[None, Depends(require_worker_token)],
) -> WorkerClaimResponse:
    settings = get_app_settings(request)
    claimed = await service.claim_job_for_worker(
        session,
        worker_id=payload.worker_id,
        runtime_kind=payload.runtime_kind,
        settings=settings,
    )
    if claimed.job is not None:
        broker: ExecutionEventBroker = request.app.state.execution_broker
        broker.notify_local(claimed.job.job_id)
    return claimed


@internal_router.post(
    "/jobs/{job_id}/result",
    responses={
        401: {"model": ErrorResponse, "description": "Invalid worker token"},
        409: {"model": ErrorResponse, "description": "Invalid or expired lease"},
        422: {"model": ErrorResponse, "description": "Untrusted payload rejected"},
    },
    summary="Submit bounded execution result from worker (treated as untrusted data)",
)
async def submit_result(
    job_id: uuid.UUID,
    payload: WorkerResultRequest,
    request: Request,
    session: DbSession,
    _auth: Annotated[None, Depends(require_worker_token)],
) -> dict[str, str]:
    try:
        updated = await service.record_worker_result(session, job_id=job_id, payload=payload)
    except service.UntrustedPayloadError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc
    except service.InvalidLeaseError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    broker: ExecutionEventBroker = request.app.state.execution_broker
    broker.notify_local(updated.id)
    return {"status": updated.status}
