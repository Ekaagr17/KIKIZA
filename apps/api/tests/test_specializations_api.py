"""Real PostgreSQL 18 integration tests for specialization catalog & filtering."""

from __future__ import annotations

import asyncio
import os
import sys
import uuid
from collections.abc import Coroutine
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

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


def test_specializations_empty_and_filtering_roundtrip() -> None:
    """Verify empty-list compatibility and ?specialization filtering on subjects & practice."""
    assert TEST_DB_URL is not None

    async def _exercise() -> None:
        settings = Settings(
            _env_file=None,
            kikiza_env="test",
            kikiza_log_level="WARNING",
            kikiza_cors_origins="http://localhost:3000",
            database_url=TEST_DB_URL,
            kikiza_execution_enabled=False,
        )
        get_settings.cache_clear()
        app = create_app(settings)
        engine = create_async_engine(TEST_DB_URL, future=True)
        factory = async_sessionmaker(engine, expire_on_commit=False)

        tag = uuid.uuid4().hex[:8]
        spec_a_slug = f"spec-a-{tag}"
        spec_b_slug = f"spec-b-{tag}"
        subj_a_id: uuid.UUID | None = None
        subj_b_id: uuid.UUID | None = None
        spec_a_id: uuid.UUID | None = None
        spec_b_id: uuid.UUID | None = None
        cv_id: uuid.UUID | None = None
        created_cv = False

        try:
            async with (
                app.router.lifespan_context(app),
                AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client,
            ):
                empty_res = await client.get("/api/v1/curriculum/specializations")
                assert empty_res.status_code == 200
                body = empty_res.json()
                assert isinstance(body["items"], list)
                assert body["total"] == len(body["items"])

                async with factory() as db:
                    cv_row = (
                        await db.execute(
                            text(
                                "SELECT id FROM curriculum_versions "
                                "WHERE programme_key = 'btech-cse' AND status = 'approved' "
                                "ORDER BY is_demo ASC, approved_at DESC NULLS LAST, "
                                "created_at DESC LIMIT 1"
                            )
                        )
                    ).first()
                    if cv_row is None:
                        cv_id = (
                            await db.execute(
                                text(
                                    "INSERT INTO curriculum_versions "
                                    "(programme_key, version_code, title, status, is_demo) "
                                    "VALUES ('btech-cse', :vc, 'Spec Test CV', 'approved', true) "
                                    "RETURNING id"
                                ),
                                {"vc": f"spec-test-{tag}"},
                            )
                        ).scalar_one()
                        created_cv = True
                        sem_id = (
                            await db.execute(
                                text(
                                    "INSERT INTO semesters "
                                    "(curriculum_version_id, semester_number, title, "
                                    "sequence_order) "
                                    "VALUES (:cv, 3, 'Semester 3', 0) RETURNING id"
                                ),
                                {"cv": cv_id},
                            )
                        ).scalar_one()
                    else:
                        cv_id = cv_row[0]
                        sem_row = (
                            await db.execute(
                                text(
                                    "SELECT id FROM semesters "
                                    "WHERE curriculum_version_id = :cv AND semester_number = 3 "
                                    "LIMIT 1"
                                ),
                                {"cv": cv_id},
                            )
                        ).first()
                        if sem_row is None:
                            sem_id = (
                                await db.execute(
                                    text(
                                        "INSERT INTO semesters "
                                        "(curriculum_version_id, semester_number, title, "
                                        "sequence_order) "
                                        "VALUES (:cv, 3, 'Semester 3', 99) RETURNING id"
                                    ),
                                    {"cv": cv_id},
                                )
                            ).scalar_one()
                        else:
                            sem_id = sem_row[0]

                    ins_spec = text(
                        "INSERT INTO specializations "
                        "(slug, code, name, short_name, starts_at_semester, sort_order) "
                        "VALUES (:slug, :code, :name, :short, 3, :ord) RETURNING id"
                    )
                    spec_a_id = (
                        await db.execute(
                            ins_spec,
                            {
                                "slug": spec_a_slug,
                                "code": f"SA{tag[:4].upper()}",
                                "name": "Spec A",
                                "short": "Spec A",
                                "ord": 100,
                            },
                        )
                    ).scalar_one()
                    spec_b_id = (
                        await db.execute(
                            ins_spec,
                            {
                                "slug": spec_b_slug,
                                "code": f"SB{tag[:4].upper()}",
                                "name": "Spec B",
                                "short": "Spec B",
                                "ord": 101,
                            },
                        )
                    ).scalar_one()

                    next_order = int(
                        (
                            await db.execute(
                                text(
                                    "SELECT COALESCE(MAX(sequence_order), -1) + 1 "
                                    "FROM subjects WHERE semester_id = :sid"
                                ),
                                {"sid": sem_id},
                            )
                        ).scalar_one()
                    )
                    ins_subj = text(
                        "INSERT INTO subjects "
                        "(semester_id, code, slug, title, subject_kind, "
                        "subject_track_type, sequence_order, status, is_demo) "
                        "VALUES (:sid, :code, :slug, :title, 'elective', "
                        "'specialization', :ord, 'approved', true) RETURNING id"
                    )
                    subj_a_id = (
                        await db.execute(
                            ins_subj,
                            {
                                "sid": sem_id,
                                "code": f"TA{tag[:4].upper()}",
                                "slug": f"track-a-{tag}",
                                "title": "Track A Subject",
                                "ord": next_order,
                            },
                        )
                    ).scalar_one()
                    subj_b_id = (
                        await db.execute(
                            ins_subj,
                            {
                                "sid": sem_id,
                                "code": f"TB{tag[:4].upper()}",
                                "slug": f"track-b-{tag}",
                                "title": "Track B Subject",
                                "ord": next_order + 1,
                            },
                        )
                    ).scalar_one()

                    await db.execute(
                        text(
                            "INSERT INTO subject_specializations "
                            "(subject_id, specialization_id) VALUES (:s, :p)"
                        ),
                        [{"s": subj_a_id, "p": spec_a_id}, {"s": subj_b_id, "p": spec_b_id}],
                    )

                    ins_unit = text(
                        "INSERT INTO units "
                        "(subject_id, unit_number, title, sequence_order, status, is_demo) "
                        "VALUES (:sid, 1, :title, 0, 'approved', true) RETURNING id"
                    )
                    unit_a_id = (
                        await db.execute(ins_unit, {"sid": subj_a_id, "title": "Unit A"})
                    ).scalar_one()
                    unit_b_id = (
                        await db.execute(ins_unit, {"sid": subj_b_id, "title": "Unit B"})
                    ).scalar_one()

                    ins_topic = text(
                        "INSERT INTO topics "
                        "(unit_id, slug, title, sequence_order, difficulty, "
                        "topic_archetype, status, is_demo) "
                        "VALUES (:uid, :slug, :title, 0, 'foundational', "
                        "'concept_theory', 'approved', true) RETURNING id"
                    )
                    topic_a_id = (
                        await db.execute(
                            ins_topic,
                            {"uid": unit_a_id, "slug": f"topic-a-{tag}", "title": "Topic A"},
                        )
                    ).scalar_one()
                    topic_b_id = (
                        await db.execute(
                            ins_topic,
                            {"uid": unit_b_id, "slug": f"topic-b-{tag}", "title": "Topic B"},
                        )
                    ).scalar_one()

                    ins_q = text(
                        "INSERT INTO practice_questions "
                        "(topic_id, code, question_type, prompt, options_json, "
                        "correct_option_index, explanation, difficulty, marks, "
                        "sequence_order, origin_kind, status, is_demo) "
                        "VALUES (:tid, :code, 'mcq', :prompt, '[\"A\",\"B\"]', 0, "
                        ":exp, 'foundational', 1, 0, 'demo', 'published', true)"
                    )
                    await db.execute(
                        ins_q,
                        [
                            {
                                "tid": topic_a_id,
                                "code": f"QA-{tag}",
                                "prompt": "Prompt A?",
                                "exp": "Exp A",
                            },
                            {
                                "tid": topic_b_id,
                                "code": f"QB-{tag}",
                                "prompt": "Prompt B?",
                                "exp": "Exp B",
                            },
                        ],
                    )
                    await db.commit()

                list_res = await client.get("/api/v1/curriculum/specializations")
                assert list_res.status_code == 200
                by_slug = {item["slug"]: item for item in list_res.json()["items"]}
                assert by_slug[spec_a_slug]["subject_count"] == 1
                assert by_slug[spec_b_slug]["subject_count"] == 1

                filtered_res = await client.get(
                    f"/api/v1/semesters/{sem_id}/subjects?specialization={spec_a_slug}&limit=50"
                )
                assert filtered_res.status_code == 200
                filtered_slugs = {s["slug"] for s in filtered_res.json()["items"]}
                assert f"track-a-{tag}" in filtered_slugs
                assert f"track-b-{tag}" not in filtered_slugs

                unfiltered_res = await client.get(f"/api/v1/semesters/{sem_id}/subjects?limit=50")
                assert unfiltered_res.status_code == 200
                all_slugs = {s["slug"] for s in unfiltered_res.json()["items"]}
                assert f"track-a-{tag}" in all_slugs and f"track-b-{tag}" in all_slugs

                prac_res = await client.get(
                    f"/api/v1/practice/questions?specialization={spec_a_slug}&limit=100"
                )
                assert prac_res.status_code == 200
                prac_codes = {q["code"] for q in prac_res.json()["items"]}
                assert f"QA-{tag}" in prac_codes
                assert f"QB-{tag}" not in prac_codes
        finally:
            async with factory() as db:
                if subj_a_id and subj_b_id:
                    await db.execute(
                        text("DELETE FROM subjects WHERE id IN (:a, :b)"),
                        {"a": subj_a_id, "b": subj_b_id},
                    )
                if spec_a_id and spec_b_id:
                    await db.execute(
                        text("DELETE FROM specializations WHERE id IN (:a, :b)"),
                        {"a": spec_a_id, "b": spec_b_id},
                    )
                if created_cv and cv_id:
                    await db.execute(
                        text("DELETE FROM curriculum_versions WHERE id = :cv"),
                        {"cv": cv_id},
                    )
                await db.commit()
            await engine.dispose()
            await db_session.dispose_engine()
            get_settings.cache_clear()

    _run_async(_exercise())
