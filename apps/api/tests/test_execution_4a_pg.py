"""PostgreSQL 18 integration & security tests for Milestone 4A (KIKIZA LIVE foundation).

Covers:
- Production fail-closed gate (cannot enable execution without hardened runtime flag)
- Disabled-by-default execution (503) & worker-unavailable fail-closed (no host fallback)
- Internal worker auth (missing/wrong token 401, unconfigured 503, bad lease 409)
- Full job lifecycle: enqueue -> worker claim (no expected_output/user_id) -> result
  validated as untrusted -> durable SSE events & Last-Event-ID reconnect replay
- Cross-student job isolation (GET / cancel / SSE return identical 404)
- SSE headers (no-cache, no-transform, X-Accel-Buffering: no)
- Code submission append-only immutability trigger
- Execution job size/status CHECK constraints
"""

import asyncio
import os
import sys
import uuid
from collections.abc import Coroutine, Iterator
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError
from sqlalchemy import create_engine, text
from sqlalchemy.exc import DBAPIError, IntegrityError

from kikiza_api.core.config import Settings, get_settings
from kikiza_api.db import session as db_session
from kikiza_api.main import create_app

TEST_DB_URL = os.environ.get("KIKIZA_TEST_DATABASE_URL")
WORKER_TOKEN = "w" * 40
pytestmark = pytest.mark.skipif(
    not TEST_DB_URL,
    reason="Set KIKIZA_TEST_DATABASE_URL to run PostgreSQL 18 integration tests.",
)


def _run_async[T](coro: Coroutine[Any, Any, T]) -> T:
    if sys.platform == "win32":
        return asyncio.run(coro, loop_factory=asyncio.SelectorEventLoop)
    return asyncio.run(coro)


@pytest.fixture(scope="module")
def migrated_pg_url() -> Iterator[str]:
    assert TEST_DB_URL is not None
    api_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(api_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(api_dir / "alembic"))

    prev_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DB_URL
    get_settings.cache_clear()
    try:
        command.upgrade(alembic_cfg, "head")
        yield TEST_DB_URL
    finally:
        if prev_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev_db_url
        get_settings.cache_clear()


@pytest.fixture()
def clean_exec_env(migrated_pg_url: str) -> Iterator[str]:
    engine = create_engine(migrated_pg_url)
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE TABLE code_submissions, execution_job_events, execution_jobs, "
                    "worker_heartbeats, coding_test_cases, coding_exercises, "
                    "question_attempts, student_topic_progress, user_sessions, "
                    "auth_rate_limit_buckets, users CASCADE"
                )
            )
        yield migrated_pg_url
    finally:
        engine.dispose()


def _cfg(url: str, *, enabled: bool = True, worker_token: str | None = WORKER_TOKEN) -> Settings:
    return Settings(
        _env_file=None,
        kikiza_env="test",
        database_url=url,
        kikiza_cookie_secure=False,
        kikiza_cors_origins="http://127.0.0.1:3000",
        kikiza_argon2_memory_kib=19456,
        kikiza_argon2_time_cost=2,
        kikiza_argon2_parallelism=1,
        kikiza_execution_enabled=enabled,
        kikiza_worker_token=worker_token,
        kikiza_exec_sse_heartbeat_seconds=1.0,
        kikiza_exec_sse_max_seconds=5.0,
    )


def test_production_blocks_unhardened_execution() -> None:
    with pytest.raises(ValidationError, match="KIKIZA_HARDENED_RUNTIME_CONFIRMED"):
        Settings(
            _env_file=None,
            kikiza_env="production",
            kikiza_cookie_secure=True,
            kikiza_cors_origins="https://kikiza.example.edu",
            kikiza_execution_enabled=True,
            kikiza_hardened_runtime_confirmed=False,
        )


def test_execution_disabled_returns_503(clean_exec_env: str) -> None:
    async def _run() -> None:
        cfg = _cfg(clean_exec_env, enabled=False)
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://127.0.0.1:3000",
                headers={"Origin": "http://127.0.0.1:3000"},
            ) as client:
                reg = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "disabled@example.edu",
                        "display_name": "Dis",
                        "password": "twelve plus chars ok",
                    },
                )
                assert reg.status_code == 201
                csrf = reg.json()["csrf_token"]
                resp = await client.post(
                    "/api/v1/execution/jobs",
                    json={"source_code": "print(1)"},
                    headers={"X-CSRF-Token": csrf},
                )
                assert resp.status_code == 503
        finally:
            await db_session.dispose_engine()

    _run_async(_run())


def test_worker_auth_fail_closed_sse_replay_and_student_isolation(clean_exec_env: str) -> None:
    async def _run() -> None:
        cfg = _cfg(clean_exec_env, enabled=True, worker_token=WORKER_TOKEN)
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            transport = ASGITransport(app=app)
            async with (
                AsyncClient(
                    transport=transport,
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as student_a,
                AsyncClient(
                    transport=transport,
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as student_b,
                AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as worker,
            ):
                # Register A & B.
                ra = await student_a.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "exec-a@example.edu",
                        "display_name": "Alice",
                        "password": "alice strong passphrase",
                    },
                )
                rb = await student_b.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "exec-b@example.edu",
                        "display_name": "Bob",
                        "password": "bob strong passphrase!",
                    },
                )
                assert ra.status_code == 201 and rb.status_code == 201
                csrf_a = ra.json()["csrf_token"]
                csrf_b = rb.json()["csrf_token"]

                # Unauthenticated / wrong-token worker rejected.
                assert (
                    await worker.post("/internal/v1/worker/claim", json={"worker_id": "w1"})
                ).status_code == 401
                assert (
                    await worker.post(
                        "/internal/v1/worker/claim",
                        json={"worker_id": "w1"},
                        headers={"Authorization": "Bearer wrong"},
                    )
                ).status_code == 401

                # No worker heartbeat yet -> submitting job fails closed with worker_unavailable!
                unavail = await student_a.post(
                    "/api/v1/execution/jobs",
                    json={"source_code": "print('must not run on host')"},
                    headers={"X-CSRF-Token": csrf_a},
                )
                assert unavail.status_code == 202
                assert unavail.json()["status"] == "worker_unavailable"

                # Worker checks in (empty queue) -> registers fresh heartbeat.
                idle = await worker.post(
                    "/internal/v1/worker/claim",
                    json={"worker_id": "w1", "runtime_kind": "docker-runc-dev"},
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                assert idle.status_code == 200 and idle.json()["job"] is None

                # Missing CSRF rejected.
                assert (
                    await student_a.post("/api/v1/execution/jobs", json={"source_code": "print(1)"})
                ).status_code == 403

                # Enqueue real job (now queued because worker is alive).
                enq = await student_a.post(
                    "/api/v1/execution/jobs",
                    json={"mode": "trace", "source_code": "x = 42\nprint(x)\n"},
                    headers={"X-CSRF-Token": csrf_a},
                )
                assert enq.status_code == 202
                job_id = enq.json()["job_id"]
                assert enq.json()["status"] == "queued"

                # Cross-student isolation: Student B cannot GET, cancel, or SSE Student A's job!
                assert (await student_b.get(f"/api/v1/execution/jobs/{job_id}")).status_code == 404
                assert (
                    await student_b.post(
                        f"/api/v1/execution/jobs/{job_id}/cancel",
                        headers={"X-CSRF-Token": csrf_b},
                    )
                ).status_code == 404
                assert (
                    await student_b.get(f"/api/v1/execution/jobs/{job_id}/events")
                ).status_code == 404

                # Worker claims job — verify NO user_id or expected_output leaked.
                claim = await worker.post(
                    "/internal/v1/worker/claim",
                    json={"worker_id": "w1", "runtime_kind": "docker-runc-dev"},
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                assert claim.status_code == 200
                claimed_job = claim.json()["job"]
                assert claimed_job["job_id"] == job_id
                assert "user_id" not in claimed_job
                assert "expected_output" not in claimed_job
                lease_token = claimed_job["lease_token"]

                # Wrong lease token rejected (409).
                bad_res = await worker.post(
                    f"/internal/v1/worker/jobs/{job_id}/result",
                    json={"lease_token": "x" * 32, "status": "succeeded"},
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                assert bad_res.status_code == 409

                # Worker submits valid bounded result.
                ok_res = await worker.post(
                    f"/internal/v1/worker/jobs/{job_id}/result",
                    json={
                        "lease_token": lease_token,
                        "status": "succeeded",
                        "stdout": "42\n",
                        "stderr": "",
                        "duration_ms": 120,
                        "trace": {"trace_schema_version": 1, "steps": []},
                    },
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                assert ok_res.status_code == 200

                # Student A opens SSE stream -> gets durable events + required proxy headers!
                sse_res = await student_a.get(f"/api/v1/execution/jobs/{job_id}/events")
                assert sse_res.status_code == 200
                assert "text/event-stream" in sse_res.headers["content-type"]
                assert sse_res.headers.get("x-accel-buffering") == "no"
                assert "no-transform" in sse_res.headers.get("cache-control", "")
                body = sse_res.text
                assert "event: status" in body
                assert "event: trace_ready" in body
                assert "event: terminal" in body
                # Must NOT leak source code or tokens inside SSE events.
                assert "x = 42" not in body
                assert lease_token not in body

                # Extract first event id and verify Last-Event-ID replay omits already-seen events!
                event_ids = [
                    int(line.split(": ", 1)[1])
                    for line in body.splitlines()
                    if line.startswith("id: ")
                ]
                assert len(event_ids) >= 3 and event_ids == sorted(event_ids)
                first_id = event_ids[0]
                replay = await student_a.get(
                    f"/api/v1/execution/jobs/{job_id}/events",
                    headers={"Last-Event-ID": str(first_id)},
                )
                replay_ids = [
                    int(line.split(": ", 1)[1])
                    for line in replay.text.splitlines()
                    if line.startswith("id: ")
                ]
                assert first_id not in replay_ids
                assert replay_ids == event_ids[1:]
        finally:
            await db_session.dispose_engine()

    _run_async(_run())


def test_execution_db_constraints_and_immutability(clean_exec_env: str) -> None:
    """Verify octet_length CHECKs, status CHECKs, and code_submissions append-only trigger."""
    engine = create_engine(clean_exec_env)
    try:
        with engine.begin() as conn:
            user_id = conn.execute(
                text(
                    "INSERT INTO users (email, display_name, password_hash, role) "
                    "VALUES ('dbchk@example.edu', 'Check', 'dummy-hash-not-used', 'student') "
                    "RETURNING id"
                )
            ).scalar_one()

            # Oversized source_code (> 32 KiB) must be rejected by DB CHECK constraint.
            with pytest.raises(IntegrityError), conn.begin_nested():
                conn.execute(
                    text(
                        "INSERT INTO execution_jobs (user_id, mode, source_code) "
                        "VALUES (:uid, 'run', :src)"
                    ),
                    {"uid": user_id, "src": "a" * 32769},
                )

            # Invalid job status must be rejected by DB CHECK constraint.
            with pytest.raises(IntegrityError), conn.begin_nested():
                conn.execute(
                    text(
                        "INSERT INTO execution_jobs (user_id, mode, source_code, status) "
                        "VALUES (:uid, 'run', 'print(1)', 'bogus')"
                    ),
                    {"uid": user_id},
                )

            # Verify code_submissions BEFORE UPDATE immutability trigger.
            # Fetch or create minimal curriculum row (topic) to satisfy coding_exercises FK.
            topic_id = conn.execute(text("SELECT id FROM topics LIMIT 1")).scalar_one_or_none()
            if topic_id is None:
                cv_id = conn.execute(
                    text(
                        "INSERT INTO curriculum_versions (version_code, title, status, is_demo) "
                        "VALUES (:code, 'Test CV', 'approved', true) RETURNING id"
                    ),
                    {"code": f"test-cv-{uuid.uuid4().hex[:6]}"},
                ).scalar_one()
                sem_id = conn.execute(
                    text(
                        "INSERT INTO semesters (curriculum_version_id, semester_number, title, "
                        "sequence_order) VALUES (:cv, 1, 'Sem 1', 1) RETURNING id"
                    ),
                    {"cv": cv_id},
                ).scalar_one()
                subj_id = conn.execute(
                    text(
                        "INSERT INTO subjects (semester_id, code, slug, title, sequence_order, "
                        "status, is_demo) VALUES (:sid, 'T1', :slug, 'Test Subj', 1, "
                        "'approved', true) RETURNING id"
                    ),
                    {"sid": sem_id, "slug": f"t-{uuid.uuid4().hex[:6]}"},
                ).scalar_one()
                unit_id = conn.execute(
                    text(
                        "INSERT INTO units (subject_id, unit_number, title, sequence_order, "
                        "status, is_demo) VALUES (:sub, 1, 'Unit 1', 1, 'approved', true) "
                        "RETURNING id"
                    ),
                    {"sub": subj_id},
                ).scalar_one()
                topic_id = conn.execute(
                    text(
                        "INSERT INTO topics (unit_id, slug, title, sequence_order, status, "
                        "is_demo) VALUES (:uid, :slug, 'Topic 1', 1, 'approved', true) "
                        "RETURNING id"
                    ),
                    {"uid": unit_id, "slug": f"top-{uuid.uuid4().hex[:6]}"},
                ).scalar_one()

            ex_id = conn.execute(
                text(
                    "INSERT INTO coding_exercises (topic_id, title, prompt, is_demo) "
                    "VALUES (:tid, 'Ex 1', 'Print 1', true) RETURNING id"
                ),
                {"tid": topic_id},
            ).scalar_one()
            conn.execute(
                text(
                    "INSERT INTO coding_test_cases "
                    "(exercise_id, label, stdin_text, expected_output, is_hidden, sequence_order) "
                    "VALUES (:eid, 'Hidden 1', '1\\n', 'secret-expected', true, 0)"
                ),
                {"eid": ex_id},
            )
            job_id = conn.execute(
                text(
                    "INSERT INTO execution_jobs (user_id, exercise_id, mode, source_code, status) "
                    "VALUES (:uid, :eid, 'submit_tests', 'print(1)', 'succeeded') RETURNING id"
                ),
                {"uid": user_id, "eid": ex_id},
            ).scalar_one()
            sub_id = conn.execute(
                text(
                    "INSERT INTO code_submissions "
                    "(user_id, exercise_id, execution_job_id, passed_count, total_count, "
                    "all_passed) VALUES (:uid, :eid, :jid, 1, 1, true) RETURNING id"
                ),
                {"uid": user_id, "eid": ex_id, "jid": job_id},
            ).scalar_one()

            with pytest.raises(DBAPIError, match="append-only"), conn.begin_nested():
                conn.execute(
                    text("UPDATE code_submissions SET passed_count = 0 WHERE id = :sid"),
                    {"sid": sub_id},
                )
    finally:
        engine.dispose()


def test_coordinator_sandbox_to_api_and_sse_live_docker(clean_exec_env: str) -> None:
    """Smoke test real Docker sandbox trace -> WorkerResult validation -> DB -> SSE replay."""
    worker_coord_dir = Path(__file__).resolve().parents[2] / "worker" / "coordinator"
    sys.path.insert(0, str(worker_coord_dir))
    try:
        import coordinator as worker_coord
    finally:
        sys.path.remove(str(worker_coord_dir))

    if not worker_coord.docker_is_available():
        pytest.skip("Docker daemon unavailable")

    async def _run() -> None:
        cfg = _cfg(clean_exec_env, enabled=True, worker_token=WORKER_TOKEN)
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            transport = ASGITransport(app=app)
            async with (
                AsyncClient(
                    transport=transport,
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as student,
                AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as worker,
            ):
                reg = await student.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "live-e2e@example.edu",
                        "display_name": "Live",
                        "password": "live docker passphrase!",
                    },
                )
                assert reg.status_code == 201
                csrf = reg.json()["csrf_token"]

                # Worker heartbeat check-in.
                await worker.post(
                    "/internal/v1/worker/claim",
                    json={"worker_id": "w-live", "runtime_kind": "docker-runc-dev"},
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )

                enq = await student.post(
                    "/api/v1/execution/jobs",
                    json={
                        "mode": "trace",
                        "source_code": "a = [1, 2]\nb = a\nb.append(3)\nprint(a)\n",
                    },
                    headers={"X-CSRF-Token": csrf},
                )
                assert enq.status_code == 202
                job_id = enq.json()["job_id"]

                claim = await worker.post(
                    "/internal/v1/worker/claim",
                    json={"worker_id": "w-live", "runtime_kind": "docker-runc-dev"},
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                job = claim.json()["job"]
                assert job is not None and job["job_id"] == job_id

                sbx_res = worker_coord.execute_in_sandbox(job)
                assert sbx_res.status == "succeeded", sbx_res.error_summary
                assert sbx_res.stdout.strip() == "[1, 2, 3]"
                assert sbx_res.trace is not None and len(sbx_res.trace["steps"]) >= 3

                rep = await worker.post(
                    f"/internal/v1/worker/jobs/{job_id}/result",
                    json={
                        "lease_token": job["lease_token"],
                        "status": sbx_res.status,
                        "stdout": sbx_res.stdout,
                        "stderr": sbx_res.stderr,
                        "stdout_truncated": sbx_res.stdout_truncated,
                        "stderr_truncated": sbx_res.stderr_truncated,
                        "duration_ms": sbx_res.duration_ms,
                        "error_summary": sbx_res.error_summary,
                        "trace": sbx_res.trace,
                    },
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                assert rep.status_code == 200

                detail = await student.get(f"/api/v1/execution/jobs/{job_id}")
                assert detail.status_code == 200
                body = detail.json()
                assert body["status"] == "succeeded"
                assert body["stdout"].strip() == "[1, 2, 3]"
                assert body["trace"]["trace_schema_version"] == 1

                sse = await student.get(f"/api/v1/execution/jobs/{job_id}/events")
                assert sse.status_code == 200
                assert "event: trace_ready" in sse.text
                assert "event: terminal" in sse.text
        finally:
            await db_session.dispose_engine()

    _run_async(_run())


def test_audit_regressions_cancel_lease_malformed_nul_and_sse_edges(clean_exec_env: str) -> None:
    """Verify audit remediations: repeated cancel, stale leases, malformed/NUL results, SSE."""

    async def _run() -> None:
        cfg = _cfg(clean_exec_env, enabled=True, worker_token=WORKER_TOKEN)
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            transport = ASGITransport(app=app)
            async with (
                AsyncClient(
                    transport=transport,
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as student,
                AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as worker,
            ):
                reg = await student.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "audit@example.edu",
                        "display_name": "Audit",
                        "password": "audit strong passphrase!",
                    },
                )
                assert reg.status_code == 201
                csrf = reg.json()["csrf_token"]

                # Worker online check-in.
                await worker.post(
                    "/internal/v1/worker/claim",
                    json={"worker_id": "w-audit", "runtime_kind": "docker-runc-dev"},
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )

                # Non-existent topic_id returns 404 (not FK 500).
                bad_topic = await student.post(
                    "/api/v1/execution/jobs",
                    json={"source_code": "print(1)", "topic_id": str(uuid.uuid4())},
                    headers={"X-CSRF-Token": csrf},
                )
                assert bad_topic.status_code == 404

                # 1. Repeated cancellation of queued job emits exactly ONE terminal event.
                j1 = (
                    await student.post(
                        "/api/v1/execution/jobs",
                        json={"source_code": "print(1)"},
                        headers={"X-CSRF-Token": csrf},
                    )
                ).json()["job_id"]
                c1 = await student.post(
                    f"/api/v1/execution/jobs/{j1}/cancel", headers={"X-CSRF-Token": csrf}
                )
                c2 = await student.post(
                    f"/api/v1/execution/jobs/{j1}/cancel", headers={"X-CSRF-Token": csrf}
                )
                assert c1.status_code == 200 and c1.json()["status"] == "cancelled"
                assert c2.status_code == 200 and c2.json()["status"] == "cancelled"

                # Last-Event-ID edge cases (negative, non-numeric, INT64_MAX+1) never 500.
                for raw_id in ("-5", "abc", "99999999999999999999"):
                    ev_r = await student.get(
                        f"/api/v1/execution/jobs/{j1}/events",
                        headers={"Last-Event-ID": raw_id},
                    )
                    assert ev_r.status_code == 200
                    assert ev_r.text.count("event: terminal") == 1

                # Cache-Control: no-store on job GET detail.
                det = await student.get(f"/api/v1/execution/jobs/{j1}")
                assert det.status_code == 200
                assert det.headers.get("cache-control") == "no-store"

                # 2. Stale lease recovery & exhaustion (attempt 1 -> expired -> 2 -> sandbox_error).
                j2 = (
                    await student.post(
                        "/api/v1/execution/jobs",
                        json={"source_code": "print(2)"},
                        headers={"X-CSRF-Token": csrf},
                    )
                ).json()["job_id"]
                cl1 = (
                    await worker.post(
                        "/internal/v1/worker/claim",
                        json={"worker_id": "w1"},
                        headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                    )
                ).json()["job"]
                assert cl1["job_id"] == j2

                engine = create_engine(clean_exec_env)
                try:
                    with engine.begin() as conn:
                        conn.execute(
                            text(
                                "UPDATE execution_jobs "
                                "SET lease_expires_at = now() - interval '5 seconds' "
                                "WHERE id = :jid"
                            ),
                            {"jid": uuid.UUID(j2)},
                        )
                    # Second claim re-leases attempt 2.
                    cl2 = (
                        await worker.post(
                            "/internal/v1/worker/claim",
                            json={"worker_id": "w2"},
                            headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                        )
                    ).json()["job"]
                    assert cl2["job_id"] == j2 and cl2["lease_token"] != cl1["lease_token"]

                    # Expire attempt 2 -> next claim marks sandbox_error (no infinite retry).
                    with engine.begin() as conn:
                        conn.execute(
                            text(
                                "UPDATE execution_jobs "
                                "SET lease_expires_at = now() - interval '5 seconds' "
                                "WHERE id = :jid"
                            ),
                            {"jid": uuid.UUID(j2)},
                        )
                    cl3 = (
                        await worker.post(
                            "/internal/v1/worker/claim",
                            json={"worker_id": "w2"},
                            headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                        )
                    ).json()["job"]
                    assert cl3 is None
                    j2_det = (await student.get(f"/api/v1/execution/jobs/{j2}")).json()
                    assert j2_det["status"] == "sandbox_error"
                    assert j2_det["error_summary"]["type"] == "WorkerLeaseExpired"
                finally:
                    engine.dispose()

                # 3. Malformed/oversized worker results rejected (422) & NUL bytes stripped cleanly.
                j3 = (
                    await student.post(
                        "/api/v1/execution/jobs",
                        json={"source_code": "print('hi')"},
                        headers={"X-CSRF-Token": csrf},
                    )
                ).json()["job_id"]
                cl_j3 = (
                    await worker.post(
                        "/internal/v1/worker/claim",
                        json={"worker_id": "w3"},
                        headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                    )
                ).json()["job"]
                lt3 = cl_j3["lease_token"]

                # Extra unexpected field rejected.
                assert (
                    await worker.post(
                        f"/internal/v1/worker/jobs/{j3}/result",
                        json={"lease_token": lt3, "status": "succeeded", "evil": 1},
                        headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                    )
                ).status_code == 422

                # Oversized error_summary (> 4 KiB) rejected.
                assert (
                    await worker.post(
                        f"/internal/v1/worker/jobs/{j3}/result",
                        json={
                            "lease_token": lt3,
                            "status": "failed",
                            "error_summary": {"message": "E" * 5000},
                        },
                        headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                    )
                ).status_code == 422

                # Oversized trace (> 512 KiB + 4 KiB) rejected.
                assert (
                    await worker.post(
                        f"/internal/v1/worker/jobs/{j3}/result",
                        json={
                            "lease_token": lt3,
                            "status": "succeeded",
                            "trace": {"blob": "T" * (530 * 1024)},
                        },
                        headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                    )
                ).status_code == 422

                # Deeply nested trace (> 24 levels) rejected.
                deep: dict[str, object] = {"end": 1}
                for _ in range(28):
                    deep = {"n": deep}
                assert (
                    await worker.post(
                        f"/internal/v1/worker/jobs/{j3}/result",
                        json={"lease_token": lt3, "status": "succeeded", "trace": deep},
                        headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                    )
                ).status_code == 422

                # NUL bytes & ANSI control chars do not crash Postgres TEXT/JSONB.
                ok_nul = await worker.post(
                    f"/internal/v1/worker/jobs/{j3}/result",
                    json={
                        "lease_token": lt3,
                        "status": "succeeded",
                        "stdout": "a\x00b\x1b[31mred\x1b[0m",
                        "stderr": "c\x00d",
                        "trace": {"msg": "x\x00y"},
                    },
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                assert ok_nul.status_code == 200
                j3_det = (await student.get(f"/api/v1/execution/jobs/{j3}")).json()
                assert "\x00" not in j3_det["stdout"]
                assert "\x00" not in j3_det["stderr"]
                assert j3_det["trace"] == {"msg": "xy"}

                # 4. Cancel while running -> worker result preserves cancelled & drops trace/error.
                j4 = (
                    await student.post(
                        "/api/v1/execution/jobs",
                        json={"source_code": "print(4)"},
                        headers={"X-CSRF-Token": csrf},
                    )
                ).json()["job_id"]
                cl_j4 = (
                    await worker.post(
                        "/internal/v1/worker/claim",
                        json={"worker_id": "w4"},
                        headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                    )
                ).json()["job"]
                await student.post(
                    f"/api/v1/execution/jobs/{j4}/cancel", headers={"X-CSRF-Token": csrf}
                )
                await student.post(
                    f"/api/v1/execution/jobs/{j4}/cancel", headers={"X-CSRF-Token": csrf}
                )
                fin_j4 = await worker.post(
                    f"/internal/v1/worker/jobs/{j4}/result",
                    json={
                        "lease_token": cl_j4["lease_token"],
                        "status": "failed",
                        "error_summary": {"type": "RuntimeError", "message": "late"},
                        "trace": {"steps": [1]},
                    },
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                assert fin_j4.status_code == 200
                j4_det = (await student.get(f"/api/v1/execution/jobs/{j4}")).json()
                assert j4_det["status"] == "cancelled"
                assert j4_det["trace"] is None
                assert j4_det["error_summary"] is None
        finally:
            await db_session.dispose_engine()

    _run_async(_run())


def test_sse_live_wakeup_and_per_user_stream_cap(clean_exec_env: str) -> None:
    """Verify SSE delivers events during active wait (no full heartbeat stall) & enforces cap."""

    async def _run() -> None:
        cfg = _cfg(clean_exec_env, enabled=True, worker_token=WORKER_TOKEN)
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            transport = ASGITransport(app=app)
            async with (
                AsyncClient(
                    transport=transport,
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as student,
                AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as worker,
            ):
                reg = await student.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "sse-live@example.edu",
                        "display_name": "SSE",
                        "password": "sse live wakeup passphrase",
                    },
                )
                assert reg.status_code == 201
                csrf = reg.json()["csrf_token"]
                uid = uuid.UUID(reg.json()["user"]["id"])

                await worker.post(
                    "/internal/v1/worker/claim",
                    json={"worker_id": "w-sse"},
                    headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                )
                enq = (
                    await student.post(
                        "/api/v1/execution/jobs",
                        json={"source_code": "print(7)"},
                        headers={"X-CSRF-Token": csrf},
                    )
                ).json()
                job_id = enq["job_id"]

                # Exhaust per-user stream cap on broker directly -> 429 on SSE GET.
                broker = app.state.execution_broker
                for _ in range(cfg.kikiza_exec_max_sse_per_user):
                    assert broker.try_acquire_user_stream(uid, cfg.kikiza_exec_max_sse_per_user)
                assert (
                    await student.get(f"/api/v1/execution/jobs/{job_id}/events")
                ).status_code == 429
                for _ in range(cfg.kikiza_exec_max_sse_per_user):
                    broker.release_user_stream(uid)

                # Trigger worker claim & result concurrently while SSE stream is open.
                async def _finish_job_soon() -> None:
                    await asyncio.sleep(0.15)
                    cl = (
                        await worker.post(
                            "/internal/v1/worker/claim",
                            json={"worker_id": "w-sse"},
                            headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                        )
                    ).json()["job"]
                    assert cl is not None
                    await worker.post(
                        f"/internal/v1/worker/jobs/{job_id}/result",
                        json={
                            "lease_token": cl["lease_token"],
                            "status": "succeeded",
                            "stdout": "7\n",
                        },
                        headers={"Authorization": f"Bearer {WORKER_TOKEN}"},
                    )

                task = asyncio.create_task(_finish_job_soon())
                sse_res = await student.get(f"/api/v1/execution/jobs/{job_id}/events")
                await task
                assert sse_res.status_code == 200
                assert "event: status" in sse_res.text
                assert "event: terminal" in sse_res.text
                # Ensure stream slot was released cleanly on terminal close.
                assert broker.try_acquire_user_stream(uid, 1)
                broker.release_user_stream(uid)
        finally:
            await db_session.dispose_engine()

    _run_async(_run())
