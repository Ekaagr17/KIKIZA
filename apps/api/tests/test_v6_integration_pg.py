"""PRAXIS v6 unit + PostgreSQL 18 integration & security tests."""

from __future__ import annotations

import asyncio
import os
import sys
import uuid
from collections.abc import Coroutine
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.config import Settings, get_settings
from praxis_api.core.runtime import create_event_loop
from praxis_api.db.session import dispose_engine, get_session_factory, init_engine
from praxis_api.main import create_app
from praxis_api.modules.admin.models import AcademicReviewItem
from praxis_api.modules.curriculum.models import (
    CurriculumVersion,
    Semester,
    Subject,
    Topic,
    Unit,
)

_SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(_SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPTS_DIR))

from v6_import_local import _assert_safe_database, _scrub_restricted_text  # noqa: E402


def _run_async(coro: Coroutine[Any, Any, None]) -> None:
    asyncio.run(coro, loop_factory=create_event_loop)


_TEST_DB_URL = os.getenv("PRAXIS_TEST_DATABASE_URL")
_requires_pg = pytest.mark.skipif(
    not _TEST_DB_URL,
    reason="Set PRAXIS_TEST_DATABASE_URL to run PostgreSQL 18 integration tests.",
)


def test_production_rejects_local_authored_preview() -> None:
    """Fail closed: PRAXIS_ALLOW_LOCAL_AUTHORED_PREVIEW must NEVER be enabled in production."""
    with pytest.raises(ValidationError):
        Settings(
            praxis_env="production",
            praxis_cookie_secure=True,
            praxis_cors_origins="https://praxis.example.edu",
            praxis_allow_local_authored_preview=True,
        )


def test_v6_importer_refuses_dev_db_and_remote_hosts() -> None:
    with pytest.raises(RuntimeError, match="REFUSED"):
        _assert_safe_database("postgresql+psycopg://praxis:pw@127.0.0.1:5432/praxis")
    with pytest.raises(RuntimeError, match="non-local"):
        _assert_safe_database("postgresql+psycopg://praxis:pw@db.prod.example.com:5432/praxis_v6")
    assert _assert_safe_database("postgresql+psycopg://praxis:pw@127.0.0.1:5432/praxis_v6") == (
        "praxis_v6"
    )


def test_restricted_text_scrubber_strips_institutional_tokens() -> None:
    assert "upes" not in _scrub_restricted_text("upes-math1059-u1").lower()
    assert "UPES" not in _scrub_restricted_text("UPES handbook (handbook p. 22) notes")


async def _register(client: AsyncClient, email: str, name: str) -> str:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "display_name": name, "password": "StrongPassphrase!123"},
    )
    assert reg.status_code == 201, reg.text
    return str(reg.json()["csrf_token"])


@_requires_pg
def test_v6_analytics_notes_reading_position_and_admin_review_queue() -> None:
    _run_async(_run_v6_flow())


async def _run_v6_flow() -> None:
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
    cv_code = f"v6-test-{suffix}"
    topic_slug = f"v6-topic-{suffix}"
    review_code = f"rev-v6-{suffix}"
    alice_email = f"alice-v6-{suffix}@example.edu"
    bob_email = f"bob-v6-{suffix}@example.edu"
    admin_email = f"admin-v6-{suffix}@example.edu"

    async with factory() as db:
        assert isinstance(db, AsyncSession)
        cv = CurriculumVersion(
            programme_key="btech-cse",
            version_code=cv_code,
            title="V6 Integration Test CV",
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
            code=f"V6-{suffix[:4]}",
            slug=f"v6-subj-{suffix}",
            title="V6 Test Subject",
            sequence_order=0,
            status="approved",
            is_demo=True,
        )
        db.add(subj)
        await db.flush()
        unit = Unit(
            subject_id=subj.id,
            unit_number=0,  # Explicitly tests migration 0008 Unit 0 support!
            title="Unit 0 Intro",
            sequence_order=0,
            status="approved",
            is_demo=True,
        )
        db.add(unit)
        await db.flush()
        topic = Topic(
            unit_id=unit.id,
            slug=topic_slug,
            title="V6 Intro Topic",
            sequence_order=0,
            status="approved",
            is_demo=True,
        )
        db.add(topic)
        await db.flush()
        db.add(
            AcademicReviewItem(
                item_code=review_code,
                subject_code="V6TEST",
                unit_number=0,
                topic_id=topic.id,
                current_interpretation="Draft interpretation",
                reason_for_uncertainty="Boundary ambiguity",
                proposed_resolution="SME confirmation needed",
                review_status="needs_review",
            )
        )
        await db.commit()

    try:
        async with (
            AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://localhost:3000",
                headers={"Origin": "http://localhost:3000"},
            ) as alice,
            AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://localhost:3000",
                headers={"Origin": "http://localhost:3000"},
            ) as bob,
            AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://localhost:3000",
                headers={"Origin": "http://localhost:3000"},
            ) as admin,
        ):
            # Unauthenticated checks fail closed
            assert (await alice.get("/api/v1/me/progress/analytics")).status_code == 401
            assert (await alice.get("/api/v1/me/progress/notes")).status_code == 401
            assert (await alice.get("/api/v1/admin/academic-review-queue")).status_code == 401

            alice_csrf = await _register(alice, alice_email, "Alice V6")
            _ = await _register(bob, bob_email, "Bob V6")
            admin_csrf = await _register(admin, admin_email, "Admin V6")

            async with factory() as db:
                await db.execute(
                    text("UPDATE users SET role = 'admin' WHERE email = :e"),
                    {"e": admin_email},
                )
                await db.commit()

            # Reading position persists and is monotonic
            rp1 = await alice.put(
                f"/api/v1/me/progress/topics/{topic_slug}/reading-position",
                headers={"X-CSRF-Token": alice_csrf},
                json={"scroll_pct": 65},
            )
            assert rp1.status_code == 200
            assert rp1.json()["scroll_pct"] == 65
            rp2 = await alice.put(
                f"/api/v1/me/progress/topics/{topic_slug}/reading-position",
                headers={"X-CSRF-Token": alice_csrf},
                json={"scroll_pct": 20},
            )
            assert rp2.json()["scroll_pct"] == 65

            # Private note create, search, cross-student isolation, and delete
            await alice.put(
                f"/api/v1/me/progress/topics/{topic_slug}/note",
                headers={"X-CSRF-Token": alice_csrf},
                json={"body_markdown": "Secret Lagrange derivation note"},
            )
            a_search = await alice.get("/api/v1/me/progress/notes?q=Lagrange")
            assert a_search.status_code == 200
            assert a_search.json()["total"] == 1
            b_search = await bob.get("/api/v1/me/progress/notes?q=Lagrange")
            assert b_search.status_code == 200
            assert b_search.json()["total"] == 0

            del_note = await alice.delete(
                f"/api/v1/me/progress/topics/{topic_slug}/note",
                headers={"X-CSRF-Token": alice_csrf},
            )
            assert del_note.status_code == 200
            assert del_note.json()["deleted"] is True
            assert (await alice.get("/api/v1/me/progress/notes?q=Lagrange")).json()["total"] == 0

            # Analytics reflects Alice's viewed topic cleanly while Bob stays at 0
            a_an = (await alice.get("/api/v1/me/progress/analytics")).json()
            b_an = (await bob.get("/api/v1/me/progress/analytics")).json()
            assert a_an["viewed_topics"] == 1
            assert a_an["completed_topics"] == 0
            assert b_an["viewed_topics"] == 0

            # Admin Academic Review Queue strictly RBAC + CSRF gated
            assert (await alice.get("/api/v1/admin/academic-review-queue")).status_code == 403
            q_resp = await admin.get("/api/v1/admin/academic-review-queue")
            assert q_resp.status_code == 200
            target = next(i for i in q_resp.json()["items"] if i["item_code"] == review_code)
            assert target["review_status"] == "needs_review"

            # Missing CSRF blocked
            assert (
                await admin.patch(
                    f"/api/v1/admin/academic-review-queue/{target['id']}",
                    json={"review_status": "approved"},
                )
            ).status_code == 403

            upd = await admin.patch(
                f"/api/v1/admin/academic-review-queue/{target['id']}",
                headers={"X-CSRF-Token": admin_csrf},
                json={"review_status": "approved", "reviewer_note": "Verified in test."},
            )
            assert upd.status_code == 200
            assert upd.json()["review_status"] == "approved"
            assert upd.json()["reviewed_at"] is not None
    finally:
        async with factory() as db:
            await db.execute(
                text("DELETE FROM academic_review_items WHERE item_code = :c"),
                {"c": review_code},
            )
            await db.execute(
                text("DELETE FROM users WHERE email IN (:a, :b, :c)"),
                {"a": alice_email, "b": bob_email, "c": admin_email},
            )
            await db.execute(
                text("DELETE FROM curriculum_versions WHERE version_code = :c"),
                {"c": cv_code},
            )
            await db.commit()
        await dispose_engine()
        get_settings.cache_clear()
