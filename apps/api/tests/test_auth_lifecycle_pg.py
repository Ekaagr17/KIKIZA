"""PostgreSQL 18 integration & negative security tests for auth lifecycle endpoints."""

import asyncio
import os
import sys
import uuid
from collections.abc import Coroutine, Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session

from kikiza_api.core.config import Settings, get_settings
from kikiza_api.db import session as db_session
from kikiza_api.main import create_app
from kikiza_api.modules.auth import lifecycle
from kikiza_api.modules.auth.lifecycle import EmailVerificationToken, PasswordResetToken
from kikiza_api.modules.auth.lifecycle_router import router as lifecycle_router
from kikiza_api.modules.auth.models import User, UserSession
from kikiza_api.modules.auth.security import hash_sha256

TEST_DB_URL = os.environ.get("KIKIZA_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(
    not TEST_DB_URL,
    reason="Set KIKIZA_TEST_DATABASE_URL to run PostgreSQL 18 integration tests.",
)


def _run_async[T](coro: Coroutine[Any, Any, T]) -> T:
    if sys.platform == "win32":
        return asyncio.run(coro, loop_factory=asyncio.SelectorEventLoop)
    return asyncio.run(coro)


def _build_app(cfg: Settings) -> FastAPI:
    app = create_app(cfg)
    existing_paths = {getattr(route, "path", None) for route in app.routes}
    if "/api/v1/auth/request-verification" not in existing_paths:
        app.include_router(lifecycle_router, prefix="/api/v1")
    return app


def _test_settings(pg_url: str, **overrides: Any) -> Settings:
    return Settings(
        _env_file=None,
        kikiza_env="test",
        database_url=pg_url,
        kikiza_cookie_secure=False,
        kikiza_cors_origins="http://127.0.0.1:3000",
        kikiza_argon2_memory_kib=19456,
        kikiza_argon2_time_cost=2,
        kikiza_argon2_parallelism=1,
        **overrides,
    )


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
def clean_lifecycle_tables(migrated_pg_url: str) -> Iterator[str]:
    engine = create_engine(migrated_pg_url)
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE TABLE email_verification_tokens, password_reset_tokens, "
                    "revision_reviews, revision_card_states, xp_events, "
                    "user_gamification_state, assessment_responses, assessment_sessions, "
                    "code_submissions, execution_jobs, question_attempts, "
                    "student_topic_progress, user_sessions, auth_rate_limit_buckets, "
                    "users CASCADE"
                )
            )
            conn.execute(text("DELETE FROM revision_cards WHERE owner_user_id IS NOT NULL"))
        yield migrated_pg_url
    finally:
        engine.dispose()


def test_email_verification_flow_and_token_security(clean_lifecycle_tables: str) -> None:
    async def _run() -> None:
        cfg = _test_settings(clean_lifecycle_tables)
        app = _build_app(cfg)
        db_session.init_engine(cfg)
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://127.0.0.1:3000",
                headers={"Origin": "http://127.0.0.1:3000"},
            ) as client:
                # Unauthenticated rejected.
                unauth = await client.post("/api/v1/auth/request-verification")
                assert unauth.status_code == 401

                reg = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "verify.me@example.edu",
                        "display_name": "Verify Student",
                        "password": "correct horse battery staple",
                    },
                )
                assert reg.status_code == 201
                csrf = reg.json()["csrf_token"]
                user_id = uuid.UUID(reg.json()["user"]["id"])

                # Missing CSRF rejected.
                no_csrf = await client.post("/api/v1/auth/request-verification")
                assert no_csrf.status_code == 403

                # Valid request issues token hash only (never plaintext in DB).
                req = await client.post(
                    "/api/v1/auth/request-verification",
                    headers={"X-CSRF-Token": csrf},
                )
                assert req.status_code == 202
                assert req.headers.get("cache-control") == "no-store"
                raw_token = req.json()["dev_token"]
                assert isinstance(raw_token, str) and len(raw_token) >= 32

                engine = create_engine(clean_lifecycle_tables)
                try:
                    with Session(engine) as s:
                        row = s.execute(
                            select(EmailVerificationToken).where(
                                EmailVerificationToken.user_id == user_id
                            )
                        ).scalar_one()
                        assert row.token_hash == hash_sha256(raw_token)
                        assert row.token_hash != raw_token
                        assert row.consumed_at is None
                finally:
                    engine.dispose()

                # Invalid token rejected with 400.
                bad = await client.post(
                    "/api/v1/auth/verify-email",
                    json={"token": "invalid-token-value-1234567890"},
                )
                assert bad.status_code == 400

                # Valid verify stamps email_verified_at.
                ok = await client.post(
                    "/api/v1/auth/verify-email",
                    json={"token": raw_token},
                )
                assert ok.status_code == 200

                # Reuse rejected with 400.
                reuse = await client.post(
                    "/api/v1/auth/verify-email",
                    json={"token": raw_token},
                )
                assert reuse.status_code == 400

                # Expired token rejected with 400.
                req2 = await client.post(
                    "/api/v1/auth/request-verification",
                    headers={"X-CSRF-Token": csrf},
                )
                assert req2.status_code == 202
                expired_token = req2.json()["dev_token"]
                engine = create_engine(clean_lifecycle_tables)
                try:
                    with engine.begin() as conn:
                        past = datetime.now(UTC) - timedelta(hours=2)
                        conn.execute(
                            text(
                                "UPDATE email_verification_tokens "
                                "SET created_at = :c, expires_at = :e "
                                "WHERE token_hash = :h"
                            ),
                            {
                                "c": past - timedelta(hours=1),
                                "e": past,
                                "h": hash_sha256(expired_token),
                            },
                        )
                        verified_at = conn.execute(
                            text("SELECT email_verified_at FROM users WHERE id = :id"),
                            {"id": user_id},
                        ).scalar_one()
                        assert verified_at is not None
                finally:
                    engine.dispose()

                expired_resp = await client.post(
                    "/api/v1/auth/verify-email",
                    json={"token": expired_token},
                )
                assert expired_resp.status_code == 400
        finally:
            await db_session.dispose_engine()

    _run_async(_run())


def test_expose_dev_token_suppressed_in_production() -> None:
    prod_cfg = Settings(
        _env_file=None,
        kikiza_env="production",
        kikiza_cookie_secure=True,
        kikiza_cors_origins="https://kikiza.example.edu",
    )
    assert lifecycle.expose_dev_token("secret-token-value", prod_cfg) is None
    assert lifecycle.expose_dev_token(None, prod_cfg) is None

    dev_cfg = Settings(
        _env_file=None,
        kikiza_env="development",
        kikiza_cookie_secure=False,
        kikiza_cors_origins="http://127.0.0.1:3000",
    )
    assert lifecycle.expose_dev_token("secret-token-value", dev_cfg) == "secret-token-value"


def test_password_reset_anti_enumeration_and_revokes_all_sessions(
    clean_lifecycle_tables: str,
) -> None:
    old_pw = "old horse battery staple"
    new_pw = "new horse battery staple 2026"
    email = "reset.student@example.edu"

    async def _run() -> None:
        cfg = _test_settings(clean_lifecycle_tables)
        app = _build_app(cfg)
        db_session.init_engine(cfg)
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app),
                base_url="http://127.0.0.1:3000",
                headers={"Origin": "http://127.0.0.1:3000"},
            ) as client:
                # Unknown email returns neutral 202 and no dev_token.
                ghost = await client.post(
                    "/api/v1/auth/request-password-reset",
                    json={"email": "nobody@example.edu"},
                )
                assert ghost.status_code == 202
                assert ghost.json()["message"] == lifecycle.NEUTRAL_PASSWORD_RESET_MESSAGE
                assert ghost.json()["dev_token"] is None

                reg = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": email,
                        "display_name": "Reset Student",
                        "password": old_pw,
                    },
                )
                assert reg.status_code == 201
                user_id = uuid.UUID(reg.json()["user"]["id"])

                # Second concurrent session on another client.
                async with AsyncClient(
                    transport=ASGITransport(app=app),
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as other_client:
                    login2 = await other_client.post(
                        "/api/v1/auth/login",
                        json={"email": email, "password": old_pw},
                    )
                    assert login2.status_code == 200

                    # Request reset twice -> first token must be invalidated.
                    r1 = await client.post(
                        "/api/v1/auth/request-password-reset",
                        json={"email": email},
                    )
                    assert r1.status_code == 202
                    assert r1.json()["message"] == lifecycle.NEUTRAL_PASSWORD_RESET_MESSAGE
                    first_token = r1.json()["dev_token"]
                    assert first_token is not None

                    r2 = await client.post(
                        "/api/v1/auth/request-password-reset",
                        json={"email": email},
                    )
                    assert r2.status_code == 202
                    second_token = r2.json()["dev_token"]
                    assert second_token is not None and second_token != first_token

                    # Check DB holds SHA-256 hash only.
                    engine = create_engine(clean_lifecycle_tables)
                    try:
                        with Session(engine) as s:
                            hashes = (
                                s.execute(
                                    select(PasswordResetToken.token_hash).where(
                                        PasswordResetToken.user_id == user_id
                                    )
                                )
                                .scalars()
                                .all()
                            )
                            assert hash_sha256(second_token) in hashes
                            assert second_token not in hashes
                    finally:
                        engine.dispose()

                    # Superseded token fails with 400.
                    stale = await client.post(
                        "/api/v1/auth/reset-password",
                        json={"token": first_token, "new_password": new_pw},
                    )
                    assert stale.status_code == 400

                    # Too-short password rejected with 422.
                    short = await client.post(
                        "/api/v1/auth/reset-password",
                        json={"token": second_token, "new_password": "short"},
                    )
                    assert short.status_code == 422

                    # Valid reset succeeds and revokes ALL sessions.
                    done = await client.post(
                        "/api/v1/auth/reset-password",
                        json={"token": second_token, "new_password": new_pw},
                    )
                    assert done.status_code == 200

                    # Token reuse fails.
                    reuse = await client.post(
                        "/api/v1/auth/reset-password",
                        json={"token": second_token, "new_password": new_pw + "!"},
                    )
                    assert reuse.status_code == 400

                    # Both existing sessions must be revoked.
                    assert (await client.get("/api/v1/auth/me")).status_code == 401
                    assert (await other_client.get("/api/v1/auth/me")).status_code == 401

                    # Old password rejected, new password works.
                    assert (
                        await client.post(
                            "/api/v1/auth/login",
                            json={"email": email, "password": old_pw},
                        )
                    ).status_code == 401
                    assert (
                        await client.post(
                            "/api/v1/auth/login",
                            json={"email": email, "password": new_pw},
                        )
                    ).status_code == 200
        finally:
            await db_session.dispose_engine()

    _run_async(_run())


def test_personal_data_export_scoped_and_sanitized(clean_lifecycle_tables: str) -> None:
    async def _run() -> None:
        cfg = _test_settings(clean_lifecycle_tables)
        app = _build_app(cfg)
        db_session.init_engine(cfg)
        try:
            async with (
                AsyncClient(
                    transport=ASGITransport(app=app),
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as alice,
                AsyncClient(
                    transport=ASGITransport(app=app),
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as bob,
            ):
                assert (await alice.get("/api/v1/auth/me/export")).status_code == 401

                ra = await alice.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "alice.export@example.edu",
                        "display_name": "Alice",
                        "password": "alice strong password 123",
                    },
                )
                assert ra.status_code == 201
                alice_id = uuid.UUID(ra.json()["user"]["id"])
                alice_csrf = ra.json()["csrf_token"]

                rb = await bob.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "bob.peer@example.edu",
                        "display_name": "Bob",
                        "password": "bob strong password 456",
                    },
                )
                assert rb.status_code == 201
                bob_id = uuid.UUID(rb.json()["user"]["id"])

                # Seed one xp_event each and gamification state for Alice.
                engine = create_engine(clean_lifecycle_tables)
                try:
                    with engine.begin() as conn:
                        conn.execute(
                            text(
                                "INSERT INTO user_gamification_state "
                                "(user_id, total_xp, level, current_streak, longest_streak) "
                                "VALUES (:uid, 25, 1, 2, 3)"
                            ),
                            {"uid": alice_id},
                        )
                        conn.execute(
                            text(
                                "INSERT INTO xp_events "
                                "(user_id, source_type, source_ref_id, idempotency_key, xp_delta) "
                                "VALUES (:uid, 'topic_complete', 'ref-alice', 'idem-alice', 25)"
                            ),
                            {"uid": alice_id},
                        )
                        conn.execute(
                            text(
                                "INSERT INTO xp_events "
                                "(user_id, source_type, source_ref_id, idempotency_key, xp_delta) "
                                "VALUES (:uid, 'topic_complete', 'ref-bob', 'idem-bob', 40)"
                            ),
                            {"uid": bob_id},
                        )
                finally:
                    engine.dispose()

                resp = await alice.get("/api/v1/auth/me/export")
                assert resp.status_code == 200
                assert resp.headers.get("cache-control") == "no-store"
                body = resp.json()
                raw_text = resp.text

                assert body["profile"]["email"] == "alice.export@example.edu"
                assert "password_hash" not in body["profile"]
                assert alice_csrf not in raw_text
                assert "bob.peer@example.edu" not in raw_text
                assert "idem-bob" not in raw_text
                assert body["gamification_state"]["total_xp"] == 25
                assert len(body["xp_events"]) == 1
                assert body["xp_events"][0]["source_ref_id"] == "ref-alice"
                for key in (
                    "topic_progress",
                    "question_attempts",
                    "assessment_sessions",
                    "revision_cards_owned",
                    "revision_reviews",
                    "code_submissions",
                ):
                    assert isinstance(body[key], list)
        finally:
            await db_session.dispose_engine()

    _run_async(_run())


def test_account_deletion_password_gate_and_cascade(clean_lifecycle_tables: str) -> None:
    alice_pw = "delete me securely 2026"

    async def _run() -> None:
        cfg = _test_settings(clean_lifecycle_tables)
        app = _build_app(cfg)
        db_session.init_engine(cfg)
        try:
            async with (
                AsyncClient(
                    transport=ASGITransport(app=app),
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as alice,
                AsyncClient(
                    transport=ASGITransport(app=app),
                    base_url="http://127.0.0.1:3000",
                    headers={"Origin": "http://127.0.0.1:3000"},
                ) as bob,
            ):
                # Unauthenticated rejected.
                unauth = await alice.request(
                    "DELETE",
                    "/api/v1/auth/me",
                    json={"confirm_password": alice_pw},
                )
                assert unauth.status_code == 401

                ra = await alice.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "alice.delete@example.edu",
                        "display_name": "Alice Delete",
                        "password": alice_pw,
                    },
                )
                assert ra.status_code == 201
                alice_id = uuid.UUID(ra.json()["user"]["id"])
                alice_csrf = ra.json()["csrf_token"]

                rb = await bob.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "bob.survives@example.edu",
                        "display_name": "Bob Survives",
                        "password": "bob stays intact 2026",
                    },
                )
                assert rb.status_code == 201
                bob_id = uuid.UUID(rb.json()["user"]["id"])

                # Issue a verification token so we can confirm cascade cleanup.
                vr = await alice.post(
                    "/api/v1/auth/request-verification",
                    headers={"X-CSRF-Token": alice_csrf},
                )
                assert vr.status_code == 202

                # Missing CSRF rejected.
                no_csrf = await alice.request(
                    "DELETE",
                    "/api/v1/auth/me",
                    json={"confirm_password": alice_pw},
                )
                assert no_csrf.status_code == 403

                # Wrong password fails closed with 403.
                wrong_pw = await alice.request(
                    "DELETE",
                    "/api/v1/auth/me",
                    headers={"X-CSRF-Token": alice_csrf},
                    json={"confirm_password": "wrong password attempt"},
                )
                assert wrong_pw.status_code == 403

                # Still alive after failed delete.
                assert (await alice.get("/api/v1/auth/me")).status_code == 200

                # Correct password deletes account, clears cookie, cascades rows.
                deleted = await alice.request(
                    "DELETE",
                    "/api/v1/auth/me",
                    headers={"X-CSRF-Token": alice_csrf},
                    json={"confirm_password": alice_pw},
                )
                assert deleted.status_code == 204
                set_cookie = deleted.headers.get("set-cookie", "")
                assert "kikiza_session=" in set_cookie
                assert "Max-Age=0" in set_cookie

                # Old session rejected.
                assert (await alice.get("/api/v1/auth/me")).status_code == 401
                # Peer completely unaffected.
                assert (await bob.get("/api/v1/auth/me")).status_code == 200

                engine = create_engine(clean_lifecycle_tables)
                try:
                    with Session(engine) as s:
                        assert s.get(User, alice_id) is None
                        assert (
                            s.execute(
                                select(UserSession).where(UserSession.user_id == alice_id)
                            ).all()
                            == []
                        )
                        assert (
                            s.execute(
                                select(EmailVerificationToken).where(
                                    EmailVerificationToken.user_id == alice_id
                                )
                            ).all()
                            == []
                        )
                        assert s.get(User, bob_id) is not None
                finally:
                    engine.dispose()
        finally:
            await db_session.dispose_engine()

    _run_async(_run())
