"""PostgreSQL LISTEN/NOTIFY fan-out broker paired with durable execution_job_events replay."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import uuid
from collections import defaultdict

import psycopg

logger = logging.getLogger("kikiza_api.execution.events")

NOTIFY_CHANNEL = "kikiza_exec_jobs"


class ExecutionEventBroker:
    """In-process fan-out from one dedicated psycopg LISTEN connection to SSE streams.

    Durable history lives in PostgreSQL ``execution_job_events`` — notifications are purely
    low-latency wakeups so missed notifications during reconnect can never lose events.
    """

    def __init__(self, database_url: str | None) -> None:
        self._dsn = _to_psycopg_dsn(database_url)
        self._subscribers: dict[uuid.UUID, set[asyncio.Event]] = defaultdict(set)
        self._user_stream_counts: dict[uuid.UUID, int] = defaultdict(int)
        self._task: asyncio.Task[None] | None = None
        self._stop = asyncio.Event()

    def start(self) -> None:
        if self._dsn is None or self._task is not None:
            return
        self._stop.clear()
        self._task = asyncio.create_task(self._listen_loop(), name="kikiza-exec-pg-listen")

    async def stop(self) -> None:
        self._stop.set()
        if self._task is not None:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None
        self._subscribers.clear()
        self._user_stream_counts.clear()

    def try_acquire_user_stream(self, user_id: uuid.UUID, max_streams: int) -> bool:
        if self._user_stream_counts[user_id] >= max_streams:
            return False
        self._user_stream_counts[user_id] += 1
        return True

    def release_user_stream(self, user_id: uuid.UUID) -> None:
        remaining = self._user_stream_counts.get(user_id, 0) - 1
        if remaining <= 0:
            self._user_stream_counts.pop(user_id, None)
        else:
            self._user_stream_counts[user_id] = remaining

    def subscribe(self, job_id: uuid.UUID) -> asyncio.Event:
        ev = asyncio.Event()
        self._subscribers[job_id].add(ev)
        return ev

    def unsubscribe(self, job_id: uuid.UUID, ev: asyncio.Event) -> None:
        bucket = self._subscribers.get(job_id)
        if bucket is None:
            return
        bucket.discard(ev)
        if not bucket:
            self._subscribers.pop(job_id, None)

    def notify_local(self, job_id: uuid.UUID) -> None:
        for ev in list(self._subscribers.get(job_id, ())):
            ev.set()

    async def _listen_loop(self) -> None:
        assert self._dsn is not None
        while not self._stop.is_set():
            try:
                async with await psycopg.AsyncConnection.connect(
                    self._dsn, autocommit=True
                ) as conn:
                    await conn.execute(f"LISTEN {NOTIFY_CHANNEL}")
                    async for note in conn.notifies():
                        if self._stop.is_set():
                            break
                        try:
                            payload = json.loads(note.payload)
                            raw_id = payload.get("job_id")
                            if isinstance(raw_id, str):
                                self.notify_local(uuid.UUID(raw_id))
                        except Exception as exc:
                            logger.debug("Ignoring malformed execution notify payload: %s", exc)
                            continue
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning(
                    "SSE LISTEN connection dropped (%s); reconnecting", type(exc).__name__
                )
                try:
                    await asyncio.wait_for(self._stop.wait(), timeout=1.5)
                except TimeoutError:
                    continue


def _to_psycopg_dsn(database_url: str | None) -> str | None:
    if not database_url:
        return None
    if database_url.startswith("postgresql+psycopg://"):
        return "postgresql://" + database_url[len("postgresql+psycopg://") :]
    return database_url
