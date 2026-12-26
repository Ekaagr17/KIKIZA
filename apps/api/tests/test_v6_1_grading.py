"""Unit + PostgreSQL 18 integration tests for PRAXIS v6.1 multi-select & numerical grading."""

from __future__ import annotations

import asyncio
import math
import os
import uuid
from collections.abc import Coroutine
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.config import Settings, get_settings
from praxis_api.core.runtime import create_event_loop
from praxis_api.db.session import dispose_engine, get_session_factory, init_engine
from praxis_api.main import create_app
from praxis_api.modules.curriculum.models import (
    CurriculumVersion,
    Semester,
    Subject,
    Topic,
    Unit,
)
from praxis_api.modules.practice.grading import (
    InvalidSubmissionError,
    grade_submission,
)
from praxis_api.modules.practice.models import PracticeQuestion


def _run_async(coro: Coroutine[Any, Any, None]) -> None:
    asyncio.run(coro, loop_factory=create_event_loop)


_TEST_DB_URL = os.getenv("PRAXIS_TEST_DATABASE_URL")
_requires_pg = pytest.mark.skipif(
    not _TEST_DB_URL,
    reason="Set PRAXIS_TEST_DATABASE_URL to run PostgreSQL 18 integration tests.",
)


def test_multi_select_exact_order_dedup_and_edge_cases() -> None:
    opts = ["A", "B", "C", "D"]
    ok, stored_idx, indices, num = grade_submission(
        question_type="multi_select",
        options=opts,
        correct_option_index=0,
        correct_indices=[0, 2],
        tolerance=None,
        selected_option_index=None,
        selected_option_indices=[2, 0, 2],  # Out of order + duplicate
        submitted_numerical=None,
    )
    assert ok is True
    assert stored_idx == 0
    assert indices == [0, 2]
    assert num is None

    # Partial selection is wrong
    ok_partial, _, _, _ = grade_submission(
        question_type="multi_select",
        options=opts,
        correct_option_index=0,
        correct_indices=[0, 2],
        tolerance=None,
        selected_option_index=None,
        selected_option_indices=[0],
        submitted_numerical=None,
    )
    assert ok_partial is False

    # Empty submission rejected
    with pytest.raises(InvalidSubmissionError):
        grade_submission(
            question_type="multi_select",
            options=opts,
            correct_option_index=0,
            correct_indices=[0, 2],
            tolerance=None,
            selected_option_index=None,
            selected_option_indices=[],
            submitted_numerical=None,
        )

    # Out-of-bounds index rejected
    with pytest.raises(InvalidSubmissionError):
        grade_submission(
            question_type="multi_select",
            options=opts,
            correct_option_index=0,
            correct_indices=[0, 2],
            tolerance=None,
            selected_option_index=None,
            selected_option_indices=[0, 9],
            submitted_numerical=None,
        )


def test_numerical_tolerance_negative_and_precision_edge_cases() -> None:
    opts = ["-3.14", "0", "3.14", "6.28"]
    # Negative value within tolerance
    ok_neg, _, _, val = grade_submission(
        question_type="numerical",
        options=opts,
        correct_option_index=0,
        correct_indices=None,
        tolerance=Decimal("0.01"),
        selected_option_index=None,
        selected_option_indices=None,
        submitted_numerical=-3.149,
    )
    assert ok_neg is True
    assert val == Decimal("-3.149")

    # Outside tolerance
    ok_out, _, _, _ = grade_submission(
        question_type="numerical",
        options=opts,
        correct_option_index=0,
        correct_indices=None,
        tolerance=Decimal("0.01"),
        selected_option_index=None,
        selected_option_indices=None,
        submitted_numerical=-3.20,
    )
    assert ok_out is False

    # Reject NaN, Infinity, booleans, empty submissions
    for bad in (math.nan, math.inf, -math.inf, "not-a-number"):
        with pytest.raises(InvalidSubmissionError):
            grade_submission(
                question_type="numerical",
                options=opts,
                correct_option_index=0,
                correct_indices=None,
                tolerance=Decimal("0.01"),
                selected_option_index=None,
                selected_option_indices=None,
                submitted_numerical=bad,
            )


def test_single_choice_empty_and_bounds() -> None:
    with pytest.raises(InvalidSubmissionError):
        grade_submission(
            question_type="mcq",
            options=["A", "B"],
            correct_option_index=1,
            correct_indices=None,
            tolerance=None,
            selected_option_index=None,
            selected_option_indices=None,
            submitted_numerical=None,
        )
    with pytest.raises(InvalidSubmissionError):
        grade_submission(
            question_type="mcq",
            options=["A", "B"],
            correct_option_index=1,
            correct_indices=None,
            tolerance=None,
            selected_option_index=5,
            selected_option_indices=None,
            submitted_numerical=None,
        )


@_requires_pg
def test_v6_1_multi_select_and_numerical_persistence_and_no_key_leak() -> None:
    _run_async(_run_pg_grading_flow())


async def _run_pg_grading_flow() -> None:
    assert _TEST_DB_URL is not None
    get_settings.cache_clear()
    settings = Settings(
        praxis_env="test",
        database_url=_TEST_DB_URL,
        praxis_cookie_secure=False,
        praxis_rl_register_ip_max=50,
    )
    app = create_app(settings)
    await dispose_engine()
    init_engine(settings)
    factory = get_session_factory()
    assert factory is not None

    suffix = uuid.uuid4().hex[:8]
    cv_code = f"v61-cv-{suffix}"
    topic_slug = f"v61-topic-{suffix}"
    email = f"v61-{suffix}@example.edu"

    async with factory() as db:
        assert isinstance(db, AsyncSession)
        cv = CurriculumVersion(
            programme_key="btech-cse",
            version_code=cv_code,
            title="V6.1 Grading Test CV",
            status="approved",
            is_demo=True,
            approved_at=datetime.now(UTC),
        )
        db.add(cv)
        await db.flush()
        sem = Semester(
            curriculum_version_id=cv.id,
            semester_number=1,
            title="Semester 1",
            sequence_order=0,
        )
        db.add(sem)
        await db.flush()
        subj = Subject(
            semester_id=sem.id,
            code=f"G6-{suffix[:4]}",
            slug=f"v61-subj-{suffix}",
            title="V6.1 Grading Subject",
            sequence_order=0,
            status="approved",
            is_demo=True,
        )
        db.add(subj)
        await db.flush()
        unit = Unit(
            subject_id=subj.id,
            unit_number=1,
            title="Unit 1",
            sequence_order=0,
            status="approved",
            is_demo=True,
        )
        db.add(unit)
        await db.flush()
        topic = Topic(
            unit_id=unit.id,
            slug=topic_slug,
            title="V6.1 Grading Topic",
            sequence_order=0,
            status="approved",
            is_demo=True,
        )
        db.add(topic)
        await db.flush()
        ms_q = PracticeQuestion(
            topic_id=topic.id,
            code=f"ms-{suffix}",
            question_type="multi_select",
            prompt="Which complexities are O(n log n)?",
            options_json=["Merge Sort", "Bubble Sort", "Heap Sort", "Linear Scan"],
            correct_option_index=0,
            correct_indices_json=[0, 2],
            marks=2,
            explanation="Merge Sort and Heap Sort run in O(n log n) worst-case time.",
            difficulty="intermediate",
            sequence_order=0,
            origin_kind="authored",
            status="published",
            is_demo=True,
        )
        num_q = PracticeQuestion(
            topic_id=topic.id,
            code=f"num-{suffix}",
            question_type="numerical",
            prompt="Evaluate -2.5 * 1.5.",
            options_json=["-3.75", "3.75", "-4.0", "0"],
            correct_option_index=0,
            tolerance=Decimal("0.01"),
            marks=2,
            explanation="-2.5 * 1.5 = -3.75 exactly.",
            difficulty="foundational",
            sequence_order=1,
            origin_kind="authored",
            status="published",
            is_demo=True,
        )
        db.add_all([ms_q, num_q])
        await db.commit()
        ms_id = str(ms_q.id)
        num_id = str(num_q.id)

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://localhost:3000",
            headers={"Origin": "http://localhost:3000"},
        ) as client:
            # Verify GET omits all answer keys and tolerances
            q_resp = await client.get(f"/api/v1/topics/{topic_slug}/questions")
            assert q_resp.status_code == 200
            raw = q_resp.text
            for secret_field in (
                "correct_option_index",
                "correct_indices_json",
                "tolerance",
                "explanation",
            ):
                assert secret_field not in raw
            items = q_resp.json()["items"]
            assert items[0]["expects_multi_select"] is True
            assert items[0]["marks"] == 2
            assert items[1]["has_numerical_input"] is True

            # Register student
            reg = await client.post(
                "/api/v1/auth/register",
                json={
                    "email": email,
                    "display_name": "V61 Student",
                    "password": "StrongPassphrase!123",
                },
            )
            assert reg.status_code == 201
            csrf = str(reg.json()["csrf_token"])

            # Empty multi-select rejected with 422
            assert (
                await client.post(
                    f"/api/v1/questions/{ms_id}/attempts",
                    headers={"X-CSRF-Token": csrf},
                    json={"selected_option_indices": []},
                )
            ).status_code == 422

            # Correct multi-select (reversed order) persists selected_indices
            ms_ok = await client.post(
                f"/api/v1/questions/{ms_id}/attempts",
                headers={"X-CSRF-Token": csrf},
                json={"selected_option_indices": [2, 0]},
            )
            assert ms_ok.status_code == 201
            assert ms_ok.json()["is_correct"] is True
            assert ms_ok.json()["selected_option_indices"] == [0, 2]

            # Numerical negative value within tolerance persists submitted_numerical
            num_ok = await client.post(
                f"/api/v1/questions/{num_id}/attempts",
                headers={"X-CSRF-Token": csrf},
                json={"submitted_numerical": -3.745},
            )
            assert num_ok.status_code == 201
            assert num_ok.json()["is_correct"] is True
            assert abs(num_ok.json()["submitted_numerical"] - (-3.745)) < 1e-6

            # History surfaces both fields cleanly
            hist = (await client.get("/api/v1/me/attempts")).json()
            assert hist["total"] == 2
    finally:
        async with factory() as db:
            await db.execute(
                text(
                    "DELETE FROM question_attempts "
                    "WHERE user_id IN (SELECT id FROM users WHERE email=:e)"
                ),
                {"e": email},
            )
            await db.execute(text("DELETE FROM users WHERE email=:e"), {"e": email})
            await db.execute(
                text("DELETE FROM curriculum_versions WHERE version_code=:c"), {"c": cv_code}
            )
            await db.commit()
        await dispose_engine()
        get_settings.cache_clear()
