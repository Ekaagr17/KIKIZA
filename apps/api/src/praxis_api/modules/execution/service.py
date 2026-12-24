"""Service orchestration for PRAXIS LIVE jobs, fail-closed worker checks & grading."""

import json
import secrets
import uuid
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.config import Settings
from praxis_api.modules.execution import repository
from praxis_api.modules.execution.models import ExecutionJob
from praxis_api.modules.execution.schemas import (
    MAX_OUTPUT_BYTES,
    MAX_TRACE_BYTES,
    ExecutionJobAccepted,
    ExecutionJobDetail,
    ExecutionLanguage,
    ExecutionMode,
    ExecutionStatus,
    WorkerClaimResponse,
    WorkerJobPayload,
    WorkerLimits,
    WorkerResultRequest,
)


class ExecutionDisabledError(RuntimeError):
    """Raised when execution is disabled by configuration (public safety gate)."""


class ExecutionNotFoundError(LookupError):
    """Raised when a job does not exist or belongs to another student."""


class ExecutionConcurrencyLimitError(RuntimeError):
    """Raised when a student exceeds max concurrent queued/running jobs."""


class InvalidLeaseError(ValueError):
    """Raised when worker result submission presents a stale or invalid lease token."""


class UntrustedPayloadError(ValueError):
    """Raised when worker result exceeds safety byte bounds."""


MAX_ERROR_SUMMARY_BYTES = 4096
MAX_JSON_DEPTH = 24


def _strip_nul_and_check_depth(value: object, depth: int = 0) -> object:
    if depth > MAX_JSON_DEPTH:
        raise UntrustedPayloadError("Nested payload exceeds maximum allowed depth")
    if isinstance(value, str):
        return value.replace("\x00", "")
    if isinstance(value, list):
        return [_strip_nul_and_check_depth(item, depth + 1) for item in value]
    if isinstance(value, dict):
        return {
            (k.replace("\x00", "") if isinstance(k, str) else str(k)): _strip_nul_and_check_depth(
                v, depth + 1
            )
            for k, v in value.items()
        }
    return value


def _validate_and_sanitize_json_dict(
    data: dict[str, object] | None, *, max_bytes: int, label: str
) -> dict[str, object] | None:
    if data is None:
        return None
    cleaned = _strip_nul_and_check_depth(data)
    if not isinstance(cleaned, dict):
        raise UntrustedPayloadError(f"{label} must be a JSON object")
    try:
        encoded = json.dumps(cleaned, allow_nan=False, separators=(",", ":")).encode("utf-8")
    except (TypeError, ValueError) as exc:
        raise UntrustedPayloadError(f"{label} contains non-JSON or non-finite values") from exc
    if len(encoded) > max_bytes:
        raise UntrustedPayloadError(f"{label} exceeds maximum allowed size")
    return cleaned


def _clip_utf8(value: str, max_bytes: int) -> tuple[str, bool]:
    cleaned = value.replace("\x00", "")
    encoded = cleaned.encode("utf-8", errors="replace")
    if len(encoded) <= max_bytes:
        return cleaned, False
    return encoded[:max_bytes].decode("utf-8", errors="ignore"), True


def to_job_detail(job: ExecutionJob) -> ExecutionJobDetail:
    return ExecutionJobDetail(
        id=job.id,
        language=cast(ExecutionLanguage, job.language),
        mode=cast(ExecutionMode, job.mode),
        status=cast(ExecutionStatus, job.status),
        stdout=job.stdout,
        stderr=job.stderr,
        stdout_truncated=job.stdout_truncated,
        stderr_truncated=job.stderr_truncated,
        error_summary=job.error_summary_json,
        trace=job.trace_json,
        duration_ms=job.duration_ms,
        cancel_requested=job.cancel_requested,
        created_at=job.created_at,
        finished_at=job.finished_at,
    )


async def enqueue_student_job(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    language: str,
    mode: str,
    source_code: str,
    stdin_text: str,
    topic_id: uuid.UUID | None,
    settings: Settings,
) -> ExecutionJobAccepted:
    if not settings.praxis_execution_enabled:
        raise ExecutionDisabledError("PRAXIS LIVE code execution is disabled in this environment.")

    if topic_id is not None and not await repository.topic_exists(session, topic_id):
        raise ExecutionNotFoundError("Topic not found")

    await repository.lock_user_enqueue_slot(session, user_id)
    active = await repository.count_active_jobs_for_user(session, user_id)
    if active >= settings.praxis_exec_max_active_per_user:
        raise ExecutionConcurrencyLimitError(
            f"At most {settings.praxis_exec_max_active_per_user} active executions allowed."
        )

    worker_alive = await repository.has_fresh_worker(
        session, ttl_seconds=settings.praxis_exec_worker_heartbeat_ttl_seconds
    )
    # Fail closed cleanly when no isolated worker is online — NEVER fall back to host execution!
    initial_status = "queued" if worker_alive else "worker_unavailable"
    job = await repository.create_job(
        session,
        user_id=user_id,
        language=language,
        mode=mode,
        source_code=source_code,
        stdin_text=stdin_text,
        topic_id=topic_id,
        initial_status=initial_status,
    )
    await session.commit()

    return ExecutionJobAccepted(
        job_id=job.id,
        status=cast(ExecutionStatus, job.status),
        events_url=f"/api/v1/execution/jobs/{job.id}/events",
    )


async def get_owned_job(
    session: AsyncSession, *, job_id: uuid.UUID, user_id: uuid.UUID
) -> ExecutionJob:
    job = await repository.get_user_job(session, job_id=job_id, user_id=user_id)
    if job is None:
        raise ExecutionNotFoundError("Execution job not found")
    return job


async def cancel_owned_job(
    session: AsyncSession, *, job_id: uuid.UUID, user_id: uuid.UUID
) -> ExecutionJobDetail:
    updated = await repository.cancel_user_job(session, job_id=job_id, user_id=user_id)
    if updated is None:
        raise ExecutionNotFoundError("Execution job not found")
    await session.commit()
    return to_job_detail(updated)


async def claim_job_for_worker(
    session: AsyncSession,
    *,
    worker_id: str,
    runtime_kind: str,
    settings: Settings,
) -> WorkerClaimResponse:
    await repository.upsert_worker_heartbeat(
        session, worker_id=worker_id, runtime_kind=runtime_kind
    )
    lease_token = secrets.token_urlsafe(32)
    job = await repository.claim_next_queued_job(
        session,
        worker_id=worker_id,
        lease_token=lease_token,
        lease_seconds=settings.praxis_exec_lease_seconds,
        max_attempts=settings.praxis_exec_max_attempts,
    )
    await session.commit()
    if job is None:
        return WorkerClaimResponse(job=None)

    return WorkerClaimResponse(
        job=WorkerJobPayload(
            job_id=job.id,
            lease_token=lease_token,
            language=cast(ExecutionLanguage, job.language),
            mode=cast(ExecutionMode, job.mode),
            source_code=job.source_code,
            stdin_text=job.stdin_text,
            limits=WorkerLimits(),
        )
    )


async def record_worker_result(
    session: AsyncSession,
    *,
    job_id: uuid.UUID,
    payload: WorkerResultRequest,
) -> ExecutionJob:
    """Treat every field returned by the worker as untrusted data."""
    trace = _validate_and_sanitize_json_dict(
        payload.trace, max_bytes=MAX_TRACE_BYTES + 4096, label="Trace payload"
    )
    error_summary = _validate_and_sanitize_json_dict(
        payload.error_summary, max_bytes=MAX_ERROR_SUMMARY_BYTES, label="Error summary"
    )

    stdout, out_trunc = _clip_utf8(payload.stdout, MAX_OUTPUT_BYTES)
    stderr, err_trunc = _clip_utf8(payload.stderr, MAX_OUTPUT_BYTES)

    updated = await repository.complete_job_with_result(
        session,
        job_id=job_id,
        lease_token=payload.lease_token,
        status=payload.status,
        stdout=stdout,
        stderr=stderr,
        stdout_truncated=payload.stdout_truncated or out_trunc,
        stderr_truncated=payload.stderr_truncated or err_trunc,
        duration_ms=payload.duration_ms,
        error_summary=error_summary,
        trace=trace,
    )
    if updated is None:
        raise InvalidLeaseError("Job not found or lease token is invalid/expired")
    await session.commit()
    return updated
