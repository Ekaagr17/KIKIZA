"""PostgreSQL 18 integration & security tests for practice grading & student isolation."""

import asyncio
import json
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
from sqlalchemy import create_engine, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from praxis_api.core.config import Settings, get_settings
from praxis_api.db import session as db_session
from praxis_api.main import create_app
from praxis_api.modules.curriculum.models import (
    CurriculumVersion,
    Semester,
    Subject,
    Topic,
    TopicContentBlock,
    Unit,
)
from praxis_api.modules.practice.models import PracticeQuestion, QuestionAttempt
from praxis_api.modules.progress.models import StudentTopicProgress

TEST_DB_URL = os.environ.get("PRAXIS_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(
    not TEST_DB_URL,
    reason="Set PRAXIS_TEST_DATABASE_URL to run PostgreSQL 18 integration tests.",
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
def seeded_topic_env(migrated_pg_url: str) -> Iterator[dict[str, str]]:
    engine = create_engine(migrated_pg_url)
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE TABLE question_attempts, student_topic_progress, "
                    "practice_questions, topic_content_blocks, topic_prerequisites, "
                    "topics, units, subjects, semesters, curriculum_source_refs, "
                    "curriculum_sources, curriculum_versions, user_sessions, "
                    "auth_rate_limit_buckets, users CASCADE"
                )
            )
        with Session(engine) as db:
            cv = CurriculumVersion(
                programme_key="btech-cse",
                version_code=f"cv-{uuid.uuid4().hex[:6]}",
                title="Test CV",
                status="approved",
                is_demo=True,
            )
            db.add(cv)
            db.flush()
            sem = Semester(
                curriculum_version_id=cv.id,
                semester_number=1,
                title="Semester 1",
                sequence_order=0,
            )
            db.add(sem)
            db.flush()
            subj = Subject(
                semester_id=sem.id,
                code="T-101",
                slug="test-subject",
                title="Test Subject",
                sequence_order=0,
                status="approved",
                is_demo=True,
            )
            db.add(subj)
            db.flush()
            unit = Unit(
                subject_id=subj.id,
                unit_number=1,
                title="Unit 1",
                sequence_order=0,
                status="approved",
                is_demo=True,
            )
            db.add(unit)
            db.flush()
            topic = Topic(
                unit_id=unit.id,
                slug="binary-search-test",
                title="Binary Search Test",
                sequence_order=0,
                status="approved",
                is_demo=True,
            )
            db.add(topic)
            db.flush()
            # Legacy practice content block intentionally containing answer key to test redaction!
            db.add(
                TopicContentBlock(
                    topic_id=topic.id,
                    pillar="practice",
                    content_kind="mcq",
                    title="Legacy block",
                    payload_json={
                        "prompt": "Old?",
                        "options": ["a", "b"],
                        "correctIndex": 1,
                        "explanation": "SHOULD_BE_REDACTED",
                    },
                    sequence_order=0,
                    origin_kind="demo",
                    status="published",
                )
            )
            q_pub = PracticeQuestion(
                topic_id=topic.id,
                code="q1",
                prompt="Which half is discarded when arr[mid] > target?",
                options_json=["Left half", "Right half"],
                correct_option_index=1,
                explanation="Because the array is sorted ascending.",
                sequence_order=0,
                origin_kind="demo",
                status="published",
                is_demo=True,
            )
            q_ai = PracticeQuestion(
                topic_id=topic.id,
                code="q-ai",
                prompt="AI draft question",
                options_json=["A", "B"],
                correct_option_index=0,
                explanation="Unreviewed AI text",
                sequence_order=1,
                origin_kind="ai_draft",
                status="published",
                is_demo=True,
            )
            db.add_all([q_pub, q_ai])
            db.commit()
            yield {
                "url": migrated_pg_url,
                "topic_id": str(topic.id),
                "topic_slug": topic.slug,
                "q_pub_id": str(q_pub.id),
                "q_ai_id": str(q_ai.id),
            }
    finally:
        engine.dispose()


def test_db_constraints_and_attempt_immutability_trigger(
    seeded_topic_env: dict[str, str],
) -> None:
    engine = create_engine(seeded_topic_env["url"])
    topic_id = uuid.UUID(seeded_topic_env["topic_id"])
    try:
        # Duplicate sequence_order rejected.
        with pytest.raises(IntegrityError), Session(engine) as db:
            db.add(
                PracticeQuestion(
                    topic_id=topic_id,
                    code="dup-order",
                    prompt="Dup order?",
                    options_json=["a", "b"],
                    correct_option_index=0,
                    explanation="exp",
                    sequence_order=0,
                    origin_kind="demo",
                    status="draft",
                )
            )
            db.commit()

        # correct_option_index out of bounds rejected by CHECK.
        with pytest.raises(IntegrityError), Session(engine) as db:
            db.add(
                PracticeQuestion(
                    topic_id=topic_id,
                    code="oob-idx",
                    prompt="OOB?",
                    options_json=["a", "b"],
                    correct_option_index=2,
                    explanation="exp",
                    sequence_order=9,
                    origin_kind="demo",
                    status="draft",
                )
            )
            db.commit()

        # student_topic_progress requires completed_at iff status == 'completed'.
        from praxis_api.modules.auth.models import User

        with Session(engine) as db:
            u = User(
                email="constraint@example.edu",
                display_name="Constraint User",
                password_hash="x" * 20,
                role="student",
            )
            db.add(u)
            db.flush()
            user_id = u.id
            db.commit()

        with pytest.raises(IntegrityError), Session(engine) as db:
            db.add(
                StudentTopicProgress(
                    user_id=user_id,
                    topic_id=topic_id,
                    status="completed",
                    completed_at=None,
                )
            )
            db.commit()

        # question_attempts BEFORE UPDATE trigger prevents mutation.
        q_pub_id = uuid.UUID(seeded_topic_env["q_pub_id"])
        with Session(engine) as db:
            attempt = QuestionAttempt(
                user_id=user_id,
                question_id=q_pub_id,
                selected_option_index=1,
                is_correct=True,
            )
            db.add(attempt)
            db.commit()
            attempt_id = attempt.id

        with pytest.raises(DBAPIError, match="append-only"), Session(engine) as db:
            db.execute(
                text("UPDATE question_attempts SET is_correct = false WHERE id = :id"),
                {"id": attempt_id},
            )
            db.commit()
    finally:
        engine.dispose()


def test_zero_answer_leakage_demo_check_and_cross_student_isolation(
    seeded_topic_env: dict[str, str],
) -> None:
    slug = seeded_topic_env["topic_slug"]
    q_pub_id = seeded_topic_env["q_pub_id"]
    q_ai_id = seeded_topic_env["q_ai_id"]

    async def _run() -> None:
        cfg = Settings(
            _env_file=None,
            praxis_env="test",
            database_url=seeded_topic_env["url"],
            praxis_cookie_secure=False,
            praxis_cors_origins="http://127.0.0.1:3000",
            praxis_argon2_memory_kib=19456,
            praxis_argon2_time_cost=2,
            praxis_argon2_parallelism=1,
        )
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            transport = ASGITransport(app=app)
            async with (
                AsyncClient(
                    transport=transport,
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as anon,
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
            ):
                # 1. Zero answer/explanation leakage on GET (incl. legacy redaction).
                topic_res = await anon.get(f"/api/v1/topics/{slug}")
                assert topic_res.status_code == 200
                topic_raw = json.dumps(topic_res.json())
                assert "SHOULD_BE_REDACTED" not in topic_raw
                assert "correctIndex" not in topic_raw
                assert "correct_option_index" not in topic_raw

                q_res = await anon.get(f"/api/v1/topics/{slug}/questions")
                assert q_res.status_code == 200
                q_body = q_res.json()
                assert q_body["total"] == 1  # ai_draft hidden
                q_raw = json.dumps(q_body)
                assert "correct_option_index" not in q_raw
                assert "explanation" not in q_raw
                assert q_ai_id not in q_raw

                # 2. Stateless demo check works without auth and persists 0 attempts.
                oob = await anon.post(
                    "/api/v1/practice/check",
                    json={"question_id": q_pub_id, "selected_option_index": 5},
                )
                assert oob.status_code == 422

                ai_check = await anon.post(
                    "/api/v1/practice/check",
                    json={"question_id": q_ai_id, "selected_option_index": 0},
                )
                assert ai_check.status_code == 404

                demo_ok = await anon.post(
                    "/api/v1/practice/check",
                    json={"question_id": q_pub_id, "selected_option_index": 1},
                )
                assert demo_ok.status_code == 200
                assert demo_ok.json()["is_correct"] is True
                assert "sorted ascending" in demo_ok.json()["explanation"]

                # Unauthenticated protected calls return 401.
                assert (await anon.get("/api/v1/me/progress")).status_code == 401
                assert (await anon.get("/api/v1/me/attempts")).status_code == 401
                assert (
                    await anon.post(
                        f"/api/v1/questions/{q_pub_id}/attempts",
                        json={"selected_option_index": 1},
                    )
                ).status_code == 401

                # 3. Register Student A and Student B.
                reg_a = await student_a.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "alice@example.edu",
                        "display_name": "Alice",
                        "password": "alice strong passphrase",
                    },
                )
                reg_b = await student_b.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "bob@example.edu",
                        "display_name": "Bob",
                        "password": "bob strong passphrase!",
                    },
                )
                assert reg_a.status_code == 201 and reg_b.status_code == 201
                csrf_a = reg_a.json()["csrf_token"]
                csrf_b = reg_b.json()["csrf_token"]

                # 4. Student A submits wrong & completes; Student B submits right.
                sub_a = await student_a.post(
                    f"/api/v1/questions/{q_pub_id}/attempts",
                    json={"selected_option_index": 0},
                    headers={"X-CSRF-Token": csrf_a},
                )
                assert sub_a.status_code == 201
                assert sub_a.json()["is_correct"] is False
                assert "sorted ascending" in sub_a.json()["explanation"]

                prog_a = await student_a.put(
                    f"/api/v1/me/progress/topics/{slug}",
                    json={"status": "completed"},
                    headers={"X-CSRF-Token": csrf_a},
                )
                assert prog_a.status_code == 200
                assert prog_a.json()["status"] == "completed"
                assert prog_a.json()["completed_at"] is not None

                sub_b = await student_b.post(
                    f"/api/v1/questions/{q_pub_id}/attempts",
                    json={"selected_option_index": 1},
                    headers={"X-CSRF-Token": csrf_b},
                )
                assert sub_b.status_code == 201
                assert sub_b.json()["is_correct"] is True

                # 5. Strict cross-student isolation!
                ov_a = (await student_a.get("/api/v1/me/progress")).json()
                ov_b = (await student_b.get("/api/v1/me/progress")).json()
                assert (
                    ov_a["completed_topics"] == 1
                    and ov_a["total_attempts"] == 1
                    and ov_a["correct_attempts"] == 0
                )
                assert (
                    ov_b["completed_topics"] == 0
                    and ov_b["in_progress_topics"] == 1
                    and ov_b["total_attempts"] == 1
                    and ov_b["correct_attempts"] == 1
                )

                att_a = (await student_a.get("/api/v1/me/attempts")).json()
                att_b = (await student_b.get("/api/v1/me/attempts")).json()
                assert att_a["total"] == 1 and att_a["items"][0]["is_correct"] is False
                assert att_b["total"] == 1 and att_b["items"][0]["is_correct"] is True
                assert att_a["items"][0]["attempt_id"] != att_b["items"][0]["attempt_id"]

                # Demo check did not create any extra DB rows.
                engine = create_engine(seeded_topic_env["url"])
                try:
                    with Session(engine) as db:
                        total_rows = len(db.execute(select(QuestionAttempt)).scalars().all())
                        assert total_rows == 2
                finally:
                    engine.dispose()
        finally:
            await db_session.dispose_engine()

    _run_async(_run())
