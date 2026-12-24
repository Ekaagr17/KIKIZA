"""PostgreSQL repository for execution jobs, durable SSE events, leases & heartbeats."""

import json
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.modules.execution.events import NOTIFY_CHANNEL
from praxis_api.modules.execution.models import (
    TERMINAL_JOB_STATUSES,
    ExecutionJob,
    ExecutionJobEvent,
    WorkerHeartbeat,
)


async def append_job_event(
    session: AsyncSession,
    *,
    job_id: uuid.UUID,
    event_type: str,
    payload: dict[str, object],
) -> ExecutionJobEvent:
    """Persist durable SSE event AND emit minimal non-sensitive pg_notify wakeup."""
    ev = ExecutionJobEvent(job_id=job_id, event_type=event_type, payload_json=payload)
    session.add(ev)
    await session.flush()

    notify_payload = json.dumps({"job_id": str(job_id), "event_id": ev.id})
    await session.execute(
        text("SELECT pg_notify(:channel, :payload)"),
        {"channel": NOTIFY_CHANNEL, "payload": notify_payload},
    )
    return ev


async def list_job_events_after(
    session: AsyncSession,
    *,
    job_id: uuid.UUID,
    after_event_id: int,
    limit: int = 100,
) -> list[ExecutionJobEvent]:
    stmt = (
        select(ExecutionJobEvent)
        .where(
            ExecutionJobEvent.job_id == job_id,
            ExecutionJobEvent.id > after_event_id,
        )
        .order_by(ExecutionJobEvent.id.asc())
        .limit(limit)
    )
    return list((await session.execute(stmt)).scalars().all())


async def lock_user_enqueue_slot(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Serialize per-user enqueue checks to prevent TOCTOU concurrency-cap bypass."""
    key = int.from_bytes(user_id.bytes[:8], "big", signed=True)
    await session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": key})


async def topic_exists(session: AsyncSession, topic_id: uuid.UUID) -> bool:
    row = (
        await session.execute(
            text("SELECT 1 FROM topics WHERE id = :tid LIMIT 1"), {"tid": topic_id}
        )
    ).scalar_one_or_none()
    return row is not None


async def count_active_jobs_for_user(session: AsyncSession, user_id: uuid.UUID) -> int:
    stmt = select(func.count(ExecutionJob.id)).where(
        ExecutionJob.user_id == user_id,
        ExecutionJob.status.in_(("queued", "running")),
    )
    return int((await session.execute(stmt)).scalar_one())


async def has_fresh_worker(session: AsyncSession, *, ttl_seconds: int) -> bool:
    cutoff = datetime.now(UTC) - timedelta(seconds=ttl_seconds)
    stmt = select(WorkerHeartbeat.worker_id).where(WorkerHeartbeat.last_seen_at >= cutoff).limit(1)
    return (await session.execute(stmt)).scalar_one_or_none() is not None


async def upsert_worker_heartbeat(
    session: AsyncSession, *, worker_id: str, runtime_kind: str
) -> None:
    now = datetime.now(UTC)
    stmt = (
        pg_insert(WorkerHeartbeat)
        .values(worker_id=worker_id, runtime_kind=runtime_kind, last_seen_at=now)
        .on_conflict_do_update(
            index_elements=[WorkerHeartbeat.worker_id],
            set_={"runtime_kind": runtime_kind, "last_seen_at": now},
        )
    )
    await session.execute(stmt)


async def get_user_job(
    session: AsyncSession, *, job_id: uuid.UUID, user_id: uuid.UUID
) -> ExecutionJob | None:
    stmt = (
        select(ExecutionJob)
        .where(ExecutionJob.id == job_id, ExecutionJob.user_id == user_id)
        .limit(1)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def create_job(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    language: str,
    mode: str,
    source_code: str,
    stdin_text: str,
    topic_id: uuid.UUID | None,
    initial_status: str = "queued",
) -> ExecutionJob:
    now = datetime.now(UTC)
    job = ExecutionJob(
        user_id=user_id,
        topic_id=topic_id,
        language=language,
        mode=mode,
        source_code=source_code,
        stdin_text=stdin_text,
        status=initial_status,
        finished_at=now if initial_status in TERMINAL_JOB_STATUSES else None,
    )
    session.add(job)
    await session.flush()

    ev_type = "terminal" if initial_status in TERMINAL_JOB_STATUSES else "status"
    await append_job_event(
        session,
        job_id=job.id,
        event_type=ev_type,
        payload={"status": initial_status, "has_trace": False},
    )
    return job


async def cancel_user_job(
    session: AsyncSession,
    *,
    job_id: uuid.UUID,
    user_id: uuid.UUID,
) -> ExecutionJob | None:
    """Lock job row before checking/updating status to avoid racing worker completion."""
    stmt = (
        select(ExecutionJob)
        .where(ExecutionJob.id == job_id, ExecutionJob.user_id == user_id)
        .with_for_update()
        .limit(1)
    )
    job = (await session.execute(stmt)).scalar_one_or_none()
    if job is None:
        return None
    if job.status in TERMINAL_JOB_STATUSES or job.cancel_requested:
        return job
    job.cancel_requested = True
    if job.status == "queued":
        job.status = "cancelled"
        job.finished_at = datetime.now(UTC)
        await append_job_event(
            session,
            job_id=job.id,
            event_type="terminal",
            payload={"status": "cancelled", "has_trace": False},
        )
    else:
        await append_job_event(
            session,
            job_id=job.id,
            event_type="status",
            payload={"status": job.status, "cancel_requested": True},
        )
    await session.flush()
    return job


async def claim_next_queued_job(
    session: AsyncSession,
    *,
    worker_id: str,
    lease_token: str,
    lease_seconds: int,
    max_attempts: int,
) -> ExecutionJob | None:
    """Atomically claim one queued or expired-lease job using FOR UPDATE SKIP LOCKED."""
    now = datetime.now(UTC)
    lease_until = now + timedelta(seconds=lease_seconds)

    # First expire stale running jobs exceeding max_attempts cleanly (fail closed, race-safe).
    stale_exhausted = (
        (
            await session.execute(
                select(ExecutionJob)
                .where(
                    ExecutionJob.status == "running",
                    ExecutionJob.lease_expires_at < now,
                    ExecutionJob.attempt_count >= max_attempts,
                )
                .with_for_update(skip_locked=True)
            )
        )
        .scalars()
        .all()
    )
    for stale in stale_exhausted:
        stale.status = "sandbox_error"
        stale.finished_at = now
        stale.lease_token = None
        stale.lease_expires_at = None
        stale.error_summary_json = {
            "type": "WorkerLeaseExpired",
            "message": "Execution worker did not complete job within lease",
            "line": 1,
        }
        await append_job_event(
            session,
            job_id=stale.id,
            event_type="terminal",
            payload={"status": "sandbox_error", "has_trace": False},
        )

    claim_sql = text(
        """
        SELECT id FROM execution_jobs
        WHERE (
            (status = 'queued' AND cancel_requested = FALSE)
            OR (status = 'running' AND lease_expires_at < :now AND attempt_count < :max_attempts)
        )
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
        """
    )
    row = (
        await session.execute(claim_sql, {"now": now, "max_attempts": max_attempts})
    ).scalar_one_or_none()
    if row is None:
        return None

    job = await session.get(ExecutionJob, row)
    if job is None:
        return None
    job.status = "running"
    job.worker_id = worker_id
    job.lease_token = lease_token
    job.lease_expires_at = lease_until
    job.attempt_count += 1
    await session.flush()

    await append_job_event(
        session,
        job_id=job.id,
        event_type="status",
        payload={"status": "running", "has_trace": False},
    )
    return job


async def complete_job_with_result(
    session: AsyncSession,
    *,
    job_id: uuid.UUID,
    lease_token: str,
    status: str,
    stdout: str,
    stderr: str,
    stdout_truncated: bool,
    stderr_truncated: bool,
    duration_ms: int,
    error_summary: dict[str, object] | None,
    trace: dict[str, object] | None,
) -> ExecutionJob | None:
    """Validate active lease token and persist bounded untrusted worker output."""
    stmt = (
        select(ExecutionJob)
        .where(
            ExecutionJob.id == job_id,
            ExecutionJob.status == "running",
            ExecutionJob.lease_token == lease_token,
        )
        .with_for_update()
        .limit(1)
    )
    job = (await session.execute(stmt)).scalar_one_or_none()
    if job is None:
        return None

    now = datetime.now(UTC)
    final_status = "cancelled" if job.cancel_requested else status
    job.status = final_status
    job.stdout = stdout
    job.stderr = stderr
    job.stdout_truncated = stdout_truncated
    job.stderr_truncated = stderr_truncated
    job.duration_ms = duration_ms
    job.error_summary_json = error_summary if final_status != "cancelled" else None
    job.trace_json = trace if final_status != "cancelled" else None
    job.lease_token = None
    job.lease_expires_at = None
    job.finished_at = now
    await session.flush()

    if trace is not None and final_status != "cancelled":
        await append_job_event(
            session,
            job_id=job.id,
            event_type="trace_ready",
            payload={"status": final_status, "has_trace": True},
        )
    await append_job_event(
        session,
        job_id=job.id,
        event_type="terminal",
        payload={
            "status": final_status,
            "duration_ms": duration_ms,
            "has_trace": job.trace_json is not None,
            "has_error": error_summary is not None,
        },
    )
    return job


async def mark_stale_job_unavailable(session: AsyncSession, job_id: uuid.UUID) -> None:
    await session.execute(
        update(ExecutionJob)
        .where(ExecutionJob.id == job_id, ExecutionJob.status == "queued")
        .values(status="worker_unavailable", finished_at=datetime.now(UTC))
    )
