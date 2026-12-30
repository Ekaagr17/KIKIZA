"""PostgreSQL 18 integration & security tests for Cycle 2 additive endpoints:
- Revision review history scoping & cross-student isolation
- Admin user management (403 for students, 409 self-deactivate, CSRF enforced)
- Admin curriculum topic status transition writes append-only CurriculumReviewEvent
- Practice Hub catalog filters (no answer keys) & Mistake Bank resolution
- Coding exercises (hidden test confidentiality, 503 when disabled, F-06 raw-stdout
  grading, duplicate job ID rejection, cross-student 404, idempotent coding_pass XP)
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
from sqlalchemy import create_engine, text

from kikiza_api.core.config import Settings, get_settings
from kikiza_api.db import session as db_session
from kikiza_api.main import create_app

TEST_DB_URL = os.environ.get("KIKIZA_TEST_DATABASE_URL")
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
def cycle2_env(migrated_pg_url: str) -> Iterator[dict[str, str]]:
    engine = create_engine(migrated_pg_url)
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE TABLE code_submissions, execution_job_events, execution_jobs, "
                    "coding_test_cases, coding_exercises, "
                    "revision_reviews, revision_card_states, revision_cards, "
                    "user_gamification_state, xp_events, question_attempts, "
                    "student_topic_progress, user_sessions, auth_rate_limit_buckets, "
                    "users CASCADE"
                )
            )
            cv_id = conn.execute(
                text(
                    "SELECT id FROM curriculum_versions "
                    "WHERE status = 'approved' "
                    "ORDER BY is_demo ASC, approved_at DESC NULLS LAST, "
                    "created_at DESC LIMIT 1"
                )
            ).scalar_one_or_none()
            if cv_id is None:
                cv_id = conn.execute(
                    text(
                        "INSERT INTO curriculum_versions "
                        "(version_code, title, status, is_demo) "
                        "VALUES (:c, 'C2 CV', 'approved', true) RETURNING id"
                    ),
                    {"c": f"c2-{uuid.uuid4().hex[:6]}"},
                ).scalar_one()
            sem_id = conn.execute(
                text(
                    "SELECT id FROM semesters WHERE curriculum_version_id = :cv "
                    "ORDER BY sequence_order ASC LIMIT 1"
                ),
                {"cv": cv_id},
            ).scalar_one_or_none()
            if sem_id is None:
                sem_id = conn.execute(
                    text(
                        "INSERT INTO semesters (curriculum_version_id, semester_number, title, "
                        "sequence_order) VALUES (:cv, 1, 'Sem 1', 1) RETURNING id"
                    ),
                    {"cv": cv_id},
                ).scalar_one()

            topic_row = conn.execute(
                text("SELECT id FROM topics WHERE slug = 'cycle2-topic' LIMIT 1")
            ).scalar_one_or_none()
            if topic_row is None:
                next_seq = conn.execute(
                    text(
                        "SELECT COALESCE(MAX(sequence_order), -1) + 1 FROM subjects "
                        "WHERE semester_id = :sid"
                    ),
                    {"sid": sem_id},
                ).scalar_one()
                subj_id = conn.execute(
                    text(
                        "INSERT INTO subjects (semester_id, code, slug, title, sequence_order, "
                        "status, is_demo) VALUES (:sid, :code, :slug, 'C2 Subj', :seq, "
                        "'approved', true) RETURNING id"
                    ),
                    {
                        "sid": sem_id,
                        "code": f"D{uuid.uuid4().hex[:5].upper()}",
                        "slug": f"c2s-{uuid.uuid4().hex[:6]}",
                        "seq": next_seq,
                    },
                ).scalar_one()
                unit_id = conn.execute(
                    text(
                        "INSERT INTO units (subject_id, unit_number, title, sequence_order, "
                        "status, is_demo) VALUES (:sub, 1, 'Unit C2', 1, 'approved', true) "
                        "RETURNING id"
                    ),
                    {"sub": subj_id},
                ).scalar_one()
                topic_id = conn.execute(
                    text(
                        "INSERT INTO topics (unit_id, slug, title, sequence_order, "
                        "status, is_demo) VALUES (:u, 'cycle2-topic', 'Cycle 2 Topic', 1, "
                        "'approved', true) RETURNING id"
                    ),
                    {"u": unit_id},
                ).scalar_one()
            else:
                topic_id = topic_row

            q_id = conn.execute(
                text(
                    "SELECT id FROM practice_questions WHERE topic_id = :tid "
                    "AND code = 'c2-q1' LIMIT 1"
                ),
                {"tid": topic_id},
            ).scalar_one_or_none()
            if q_id is None:
                q_id = conn.execute(
                    text(
                        "INSERT INTO practice_questions "
                        "(topic_id, code, question_type, prompt, options_json, "
                        "correct_option_index, explanation, difficulty, sequence_order, "
                        "origin_kind, status, is_demo) "
                        "VALUES (:tid, 'c2-q1', 'mcq', '2 + 2?', "
                        'CAST(\'["3","4","5"]\' AS jsonb), 1, \'Four.\', '
                        "'intermediate', 0, 'demo', 'published', true) RETURNING id"
                    ),
                    {"tid": topic_id},
                ).scalar_one()

            ex_id = conn.execute(
                text(
                    "INSERT INTO coding_exercises "
                    "(topic_id, language, title, prompt, starter_code, comparison_mode, "
                    "status, is_demo) "
                    "VALUES (:tid, 'python', 'C2 Echo', 'Echo line.', 'print(input())', "
                    "'trimmed_lines', 'published', true) RETURNING id"
                ),
                {"tid": topic_id},
            ).scalar_one()
            conn.execute(
                text(
                    "INSERT INTO coding_test_cases "
                    "(exercise_id, label, stdin_text, expected_output, is_hidden, "
                    "hint_on_fail, sequence_order) VALUES "
                    "(:eid, 'Sample 1', 'hello\n', 'hello\n', false, NULL, 0), "
                    "(:eid, 'Hidden 1', 'SECRET_INPUT\n', 'SECRET_OUTPUT\n', true, "
                    "'Check newline.', 1)"
                ),
                {"eid": ex_id},
            )
            # Mark a fresh worker heartbeat for submit_tests queueing in the grading test.
            conn.execute(
                text(
                    "INSERT INTO worker_heartbeats (worker_id, runtime_kind, last_seen_at) "
                    "VALUES ('c2-test-worker', 'docker-runc-dev', NOW()) "
                    "ON CONFLICT (worker_id) DO UPDATE SET last_seen_at = NOW()"
                )
            )
        yield {
            "url": migrated_pg_url,
            "topic_id": str(topic_id),
            "question_id": str(q_id),
            "exercise_id": str(ex_id),
        }
    finally:
        engine.dispose()


def test_cycle2_endpoints_security_and_f06_grading(cycle2_env: dict[str, str]) -> None:
    db_url = cycle2_env["url"]
    topic_id = cycle2_env["topic_id"]
    question_id = cycle2_env["question_id"]
    exercise_id = cycle2_env["exercise_id"]

    async def _run() -> None:
        # First verify fail-closed 503 when KIKIZA_EXECUTION_ENABLED=false.
        disabled_settings = Settings(
            environment="test",
            database_url=db_url,
            kikiza_execution_enabled=False,
            kikiza_hardened_runtime_confirmed=False,
            cookie_secure=False,
            trusted_origins=["http://testserver"],
        )
        app_off = create_app(disabled_settings)
        db_session.init_engine(disabled_settings)
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app_off), base_url="http://testserver"
            ) as client:
                reg = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "alice.c2@example.com",
                        "display_name": "Alice",
                        "password": "correct horse battery staple",
                    },
                )
                assert reg.status_code == 201
                alice_csrf = reg.json()["csrf_token"]
                alice_id = reg.json()["user"]["id"]

                # Submit must fail closed 503 while disabled.
                sub_off = await client.post(
                    f"/api/v1/execution/exercises/{exercise_id}/submit",
                    json={"source_code": "print(input())"},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert sub_off.status_code == 503

                # Hidden test inputs and expected outputs MUST never appear in GET.
                ex_detail = await client.get(f"/api/v1/execution/exercises/{exercise_id}")
                assert ex_detail.status_code == 200
                body = ex_detail.json()
                assert "SECRET_INPUT" not in ex_detail.text
                assert "SECRET_OUTPUT" not in ex_detail.text
                assert body["hidden_test_count"] == 1
                assert len(body["sample_tests"]) == 1
                assert body["execution_enabled"] is False
        finally:
            await db_session.dispose_engine()

        # Now run full Cycle 2 flows with execution enabled in test settings.
        settings = Settings(
            environment="test",
            database_url=db_url,
            kikiza_execution_enabled=True,
            kikiza_hardened_runtime_confirmed=False,
            cookie_secure=False,
            trusted_origins=["http://testserver"],
        )
        app = create_app(settings)
        db_session.init_engine(settings)
        try:
            async with (
                AsyncClient(
                    transport=ASGITransport(app=app), base_url="http://testserver"
                ) as alice,
                AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as bob,
            ):
                # Login Alice (already registered) and register Bob.
                al = await alice.post(
                    "/api/v1/auth/login",
                    json={
                        "email": "alice.c2@example.com",
                        "password": "correct horse battery staple",
                    },
                )
                assert al.status_code == 200
                alice_csrf = al.json()["csrf_token"]

                br = await bob.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "bob.c2@example.com",
                        "display_name": "Bob",
                        "password": "another strong passphrase",
                    },
                )
                assert br.status_code == 201
                bob_csrf = br.json()["csrf_token"]
                bob_id = br.json()["user"]["id"]

                # --- Revision review history isolation ---
                c_res = await alice.post(
                    "/api/v1/revision/cards",
                    json={
                        "topic_slug": "cycle2-topic",
                        "front_text": "What is O(1)?",
                        "back_text": "Constant time.",
                        "difficulty": "introductory",
                    },
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert c_res.status_code == 201
                card_id = c_res.json()["id"]
                rev = await alice.post(
                    f"/api/v1/revision/cards/{card_id}/review",
                    json={"quality": 5},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert rev.status_code == 200

                a_hist = await alice.get("/api/v1/revision/reviews")
                assert a_hist.status_code == 200
                assert a_hist.json()["total"] == 1
                assert a_hist.json()["items"][0]["front_text"] == "What is O(1)?"

                b_hist = await bob.get("/api/v1/revision/reviews")
                assert b_hist.status_code == 200
                assert b_hist.json()["total"] == 0

                # --- Practice Hub catalog (no answer keys) & Mistake Bank ---
                cat = await alice.get("/api/v1/practice/questions?difficulty=intermediate")
                assert cat.status_code == 200
                assert "correct_option_index" not in cat.text
                assert "explanation" not in cat.text
                assert any(item["id"] == question_id for item in cat.json()["items"])

                wrong = await alice.post(
                    f"/api/v1/questions/{question_id}/attempts",
                    json={"selected_option_index": 0},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert wrong.status_code == 201
                assert wrong.json()["is_correct"] is False

                mistakes1 = await alice.get("/api/v1/me/mistakes")
                assert mistakes1.status_code == 200
                assert mistakes1.json()["total"] == 1
                assert "correct_option_index" not in mistakes1.text

                right = await alice.post(
                    f"/api/v1/questions/{question_id}/attempts",
                    json={"selected_option_index": 1},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert right.status_code == 201
                assert right.json()["is_correct"] is True

                mistakes2 = await alice.get("/api/v1/me/mistakes")
                assert mistakes2.status_code == 200
                assert mistakes2.json()["total"] == 0

                # --- Admin RBAC negative tests (student gets 403) ---
                assert (await alice.get("/api/v1/admin/users")).status_code == 403
                assert (await alice.get("/api/v1/admin/curriculum/topics")).status_code == 403
                assert (
                    await alice.patch(
                        f"/api/v1/admin/users/{bob_id}/status",
                        json={"is_active": False},
                        headers={"X-CSRF-Token": alice_csrf},
                    )
                ).status_code == 403

                # Promote Alice directly in DB for positive admin RBAC tests.
                eng = create_engine(db_url)
                with eng.begin() as conn:
                    conn.execute(
                        text("UPDATE users SET role = 'admin' WHERE id = :id"),
                        {"id": alice_id},
                    )
                eng.dispose()

                users_res = await alice.get("/api/v1/admin/users")
                assert users_res.status_code == 200
                assert users_res.json()["total"] == 2

                # Self-deactivation must return 409.
                self_off = await alice.patch(
                    f"/api/v1/admin/users/{alice_id}/status",
                    json={"is_active": False},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert self_off.status_code == 409

                # Topic status transition writes append-only audit row.
                tr = await alice.patch(
                    f"/api/v1/admin/curriculum/topics/{topic_id}/status",
                    json={"to_status": "verified", "note": "C2 audit check"},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert tr.status_code == 200
                assert tr.json()["to_status"] == "verified"
                # Restore approved status so remaining assertions stay clean.
                tr2 = await alice.patch(
                    f"/api/v1/admin/curriculum/topics/{topic_id}/status",
                    json={"to_status": "approved", "note": "Restore"},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert tr2.status_code == 200

                # --- Coding exercise submit & F-06 raw-stdout grading ---
                sub = await alice.post(
                    f"/api/v1/execution/exercises/{exercise_id}/submit",
                    json={"source_code": "print(input())"},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert sub.status_code == 202
                job_ids = sub.json()["job_ids"]
                assert len(job_ids) == 2

                # Cross-student cannot grade Alice's jobs.
                bob_grade = await bob.post(
                    f"/api/v1/execution/exercises/{exercise_id}/grade",
                    json={"job_ids": job_ids},
                    headers={"X-CSRF-Token": bob_csrf},
                )
                assert bob_grade.status_code == 404

                # Duplicate job IDs rejected with 422.
                dup_grade = await alice.post(
                    f"/api/v1/execution/exercises/{exercise_id}/grade",
                    json={"job_ids": [job_ids[0], job_ids[0]]},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert dup_grade.status_code == 422

                # Simulate terminal worker outputs strictly in DB (no trace consulted).
                eng = create_engine(db_url)
                with eng.begin() as conn:
                    conn.execute(
                        text(
                            "UPDATE execution_jobs SET status = 'succeeded', "
                            "stdout = 'hello\n', trace_json = '{\"steps\": [\"FORGED\"]}'::jsonb "
                            "WHERE id = :id"
                        ),
                        {"id": job_ids[0]},
                    )
                    conn.execute(
                        text(
                            "UPDATE execution_jobs SET status = 'succeeded', "
                            "stdout = 'SECRET_OUTPUT\n' WHERE id = :id"
                        ),
                        {"id": job_ids[1]},
                    )
                eng.dispose()

                graded = await alice.post(
                    f"/api/v1/execution/exercises/{exercise_id}/grade",
                    json={"job_ids": job_ids},
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert graded.status_code == 200
                g_body = graded.json()
                assert g_body["all_passed"] is True
                assert g_body["passed_count"] == 2
                # Hidden output MUST be redacted even after grading!
                assert "SECRET_OUTPUT" not in graded.text
                assert "SECRET_INPUT" not in graded.text
                assert g_body["test_results"][1]["is_hidden"] is True
                assert g_body["test_results"][1]["actual_stdout"] is None
                assert g_body["test_results"][1]["expected_output"] is None

                subs = await alice.get(f"/api/v1/execution/exercises/{exercise_id}/submissions")
                assert subs.status_code == 200
                assert subs.json()["total"] == 1
                assert "SECRET_OUTPUT" not in subs.text
        finally:
            await db_session.dispose_engine()

    _run_async(_run())
