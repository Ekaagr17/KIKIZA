"""PostgreSQL 18 integration tests for bookmarks, private notes, and content issue reports."""

from __future__ import annotations

import asyncio
import os
import uuid
from collections.abc import Coroutine
from datetime import UTC, datetime
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.config import Settings, get_settings
from kikiza_api.core.runtime import create_event_loop
from kikiza_api.db.session import dispose_engine, get_session_factory, init_engine
from kikiza_api.main import create_app
from kikiza_api.modules.curriculum.models import (
    CurriculumVersion,
    Semester,
    Subject,
    Topic,
    Unit,
)


def _run_async(coro: Coroutine[Any, Any, None]) -> None:
    asyncio.run(coro, loop_factory=create_event_loop)


_TEST_DB_URL = os.getenv("KIKIZA_TEST_DATABASE_URL")
_requires_pg = pytest.mark.skipif(
    not _TEST_DB_URL,
    reason="Set KIKIZA_TEST_DATABASE_URL to run PostgreSQL 18 integration tests.",
)


async def _register_and_login(client: AsyncClient, email: str, name: str) -> str:
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "display_name": name, "password": "StrongPassphrase!123"},
    )
    assert reg.status_code == 201, reg.text
    csrf = reg.json()["csrf_token"]
    assert csrf
    return str(csrf)


@_requires_pg
def test_workspace_tools_bookmarks_notes_issues_and_isolation() -> None:
    _run_async(_run_workspace_tools_flow())


async def _run_workspace_tools_flow() -> None:
    assert _TEST_DB_URL is not None
    get_settings.cache_clear()
    settings = Settings(
        kikiza_env="test",
        database_url=_TEST_DB_URL,
        kikiza_cookie_secure=False,
        kikiza_rl_register_ip_max=50,
    )
    app = create_app(settings)
    await dispose_engine()
    init_engine(settings)
    factory = get_session_factory()
    assert factory is not None

    suffix = uuid.uuid4().hex[:8]
    alice_email = f"alice-ws-{suffix}@example.edu"
    bob_email = f"bob-ws-{suffix}@example.edu"
    admin_email = f"admin-ws-{suffix}@example.edu"
    cv_code = f"ws-cv-{suffix}"
    topic_slug = f"ws-topic-{suffix}"

    # Seed an isolated published topic so this test passes on any clean migrated DB.
    async with factory() as db:
        assert isinstance(db, AsyncSession)
        cv = CurriculumVersion(
            programme_key="btech-cse",
            version_code=cv_code,
            title="Workspace Tools Test CV",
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
            code=f"WS-{suffix[:4]}",
            slug=f"ws-subj-{suffix}",
            title="Workspace Test Subject",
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
            title="Workspace Test Topic",
            sequence_order=0,
            status="approved",
            is_demo=True,
        )
        db.add(topic)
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
            # 1. Unauthenticated fails closed with 401
            assert (await alice.get("/api/v1/me/progress/bookmarks")).status_code == 401
            unauth_note = await alice.get(f"/api/v1/me/progress/topics/{topic_slug}/note")
            assert unauth_note.status_code == 401

            alice_csrf = await _register_and_login(alice, alice_email, "Alice WS")
            bob_csrf = await _register_and_login(bob, bob_email, "Bob WS")
            admin_csrf = await _register_and_login(admin, admin_email, "Admin WS")

            # Promote admin inside test DB transaction
            async with factory() as db:
                assert isinstance(db, AsyncSession)
                await db.execute(
                    text("UPDATE users SET role = 'admin' WHERE email = :e"),
                    {"e": admin_email},
                )
                await db.commit()

            # 2. Missing CSRF fails closed with 403
            assert (
                await alice.put(f"/api/v1/me/progress/topics/{topic_slug}/bookmark")
            ).status_code == 403
            assert (
                await alice.put(
                    f"/api/v1/me/progress/topics/{topic_slug}/note",
                    json={"body_markdown": "missing csrf"},
                )
            ).status_code == 403

            # 3. Bookmark idempotency + cross-student isolation
            bm1 = await alice.put(
                f"/api/v1/me/progress/topics/{topic_slug}/bookmark",
                headers={"X-CSRF-Token": alice_csrf},
            )
            assert bm1.status_code == 200
            assert bm1.json()["bookmarked"] is True

            bm2 = await alice.put(
                f"/api/v1/me/progress/topics/{topic_slug}/bookmark",
                headers={"X-CSRF-Token": alice_csrf},
            )
            assert bm2.status_code == 200
            assert (await alice.get("/api/v1/me/progress/bookmarks")).json()["total"] == 1
            assert (await bob.get("/api/v1/me/progress/bookmarks")).json()["total"] == 0
            assert (await bob.get(f"/api/v1/me/progress/topics/{topic_slug}/bookmark")).json()[
                "bookmarked"
            ] is False

            # 4. Private notes upsert + cross-student isolation
            n1 = await alice.put(
                f"/api/v1/me/progress/topics/{topic_slug}/note",
                headers={"X-CSRF-Token": alice_csrf},
                json={"body_markdown": "Binary search requires sorted input."},
            )
            assert n1.status_code == 200
            assert "sorted input" in n1.json()["body_markdown"]
            assert (await bob.get(f"/api/v1/me/progress/topics/{topic_slug}/note")).json()[
                "body_markdown"
            ] == ""

            # Bob cannot overwrite Alice's note
            await bob.put(
                f"/api/v1/me/progress/topics/{topic_slug}/note",
                headers={"X-CSRF-Token": bob_csrf},
                json={"body_markdown": "Bob private note"},
            )
            assert (await alice.get(f"/api/v1/me/progress/topics/{topic_slug}/note")).json()[
                "body_markdown"
            ] == "Binary search requires sorted input."

            # 5. Content issue report + RBAC enforcement on admin endpoints
            rep = await alice.post(
                f"/api/v1/me/progress/topics/{topic_slug}/report-issue",
                headers={"X-CSRF-Token": alice_csrf},
                json={
                    "category": "typo",
                    "description": "Minor formatting typo observed in the worked trace example.",
                },
            )
            assert rep.status_code == 201, rep.text
            report_id = rep.json()["id"]
            assert rep.json()["status"] == "open"

            # Student blocked from admin issue queue (403)
            assert (await alice.get("/api/v1/admin/issue-reports")).status_code == 403
            assert (
                await alice.patch(
                    f"/api/v1/admin/issue-reports/{report_id}",
                    headers={"X-CSRF-Token": alice_csrf},
                    json={"status": "resolved", "reviewer_note": "spoof"},
                )
            ).status_code == 403

            # Admin lists and resolves the report
            admin_list = await admin.get("/api/v1/admin/issue-reports")
            assert admin_list.status_code == 200
            assert any(item["id"] == report_id for item in admin_list.json()["items"])

            resolved = await admin.patch(
                f"/api/v1/admin/issue-reports/{report_id}",
                headers={"X-CSRF-Token": admin_csrf},
                json={"status": "resolved", "reviewer_note": "Verified and queued."},
            )
            assert resolved.status_code == 200
            assert resolved.json()["status"] == "resolved"

            # Cleanup test bookmark & test users (cascades notes & reports)
            del_bm = await alice.delete(
                f"/api/v1/me/progress/topics/{topic_slug}/bookmark",
                headers={"X-CSRF-Token": alice_csrf},
            )
            assert del_bm.status_code == 200
            assert del_bm.json()["bookmarked"] is False
    finally:
        async with factory() as db:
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
