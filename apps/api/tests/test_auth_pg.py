"""PostgreSQL 18 integration & security tests for auth, sessions, CSRF, throttling & cleanup."""

import asyncio
import importlib.util
import logging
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
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session

from kikiza_api.core.config import Settings, get_settings
from kikiza_api.db import session as db_session
from kikiza_api.main import create_app
from kikiza_api.modules.auth.models import AuthRateLimitBucket, User, UserSession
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


def _load_cleanup_module() -> Any:
    path = Path(__file__).resolve().parents[1] / "scripts" / "cleanup_auth_state.py"
    spec = importlib.util.spec_from_file_location("cleanup_auth_state", path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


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
def clean_auth_tables(migrated_pg_url: str) -> Iterator[str]:
    engine = create_engine(migrated_pg_url)
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE TABLE question_attempts, student_topic_progress, "
                    "user_sessions, auth_rate_limit_buckets, users CASCADE"
                )
            )
        yield migrated_pg_url
    finally:
        engine.dispose()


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


def test_register_login_csrf_rotation_logout_and_no_secret_storage(
    clean_auth_tables: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    raw_password = "correct horse battery staple"
    email = "student.alpha@example.edu"

    async def _run() -> None:
        cfg = _test_settings(clean_auth_tables)
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            transport = ASGITransport(app=app)
            async with AsyncClient(
                transport=transport,
                base_url="http://127.0.0.1:3000",
                headers={"Origin": "http://127.0.0.1:3000"},
            ) as client:
                # 1. Register creates student role, HttpOnly cookie, no password hash leak.
                reg = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": f"  {email.upper()} ",
                        "display_name": "Ada",
                        "password": raw_password,
                    },
                )
                assert reg.status_code == 201
                assert reg.headers.get("cache-control") == "no-store"
                reg_cookie_hdr = reg.headers["set-cookie"]
                assert "HttpOnly" in reg_cookie_hdr
                assert "SameSite=lax" in reg_cookie_hdr
                assert "Domain=" not in reg_cookie_hdr
                assert "Path=/" in reg_cookie_hdr

                reg_body = reg.json()
                assert reg_body["user"]["role"] == "student"
                assert reg_body["user"]["email"] == email
                assert "password_hash" not in reg_body["user"]
                csrf1 = reg_body["csrf_token"]
                reg_token = client.cookies.get("kikiza_session")
                assert reg_token is not None

                # 2. Duplicate email returns 409.
                dup = await client.post(
                    "/api/v1/auth/register",
                    json={"email": email, "display_name": "Ada 2", "password": raw_password},
                )
                assert dup.status_code == 409

                # 3. Missing/wrong CSRF token and foreign Origin blocked (403).
                no_csrf = await client.patch("/api/v1/auth/me", json={"display_name": "Hacker"})
                assert no_csrf.status_code == 403
                bad_csrf = await client.patch(
                    "/api/v1/auth/me",
                    json={"display_name": "Hacker"},
                    headers={"X-CSRF-Token": "wrong-token"},
                )
                assert bad_csrf.status_code == 403
                bad_origin = await client.patch(
                    "/api/v1/auth/me",
                    json={"display_name": "Hacker"},
                    headers={"X-CSRF-Token": csrf1, "Origin": "https://evil.example"},
                )
                assert bad_origin.status_code == 403
                cross_site = await client.patch(
                    "/api/v1/auth/me",
                    json={"display_name": "Hacker"},
                    headers={"X-CSRF-Token": csrf1, "Sec-Fetch-Site": "cross-site"},
                )
                assert cross_site.status_code == 403

                # 4. Valid CSRF allows profile update.
                ok_patch = await client.patch(
                    "/api/v1/auth/me",
                    json={"display_name": "Ada Lovelace"},
                    headers={"X-CSRF-Token": csrf1},
                )
                assert ok_patch.status_code == 200
                assert ok_patch.json()["user"]["display_name"] == "Ada Lovelace"

                # 5. Unknown email and wrong password return identical generic 401.
                unknown = await client.post(
                    "/api/v1/auth/login",
                    json={"email": "nobody@example.edu", "password": raw_password},
                )
                wrong_pw = await client.post(
                    "/api/v1/auth/login",
                    json={"email": email, "password": "wrong password 12345"},
                )
                assert unknown.status_code == 401
                assert wrong_pw.status_code == 401
                assert unknown.json()["error"]["message"] == wrong_pw.json()["error"]["message"]

                # 6. Login rotates session token & revokes prior cookie.
                login = await client.post(
                    "/api/v1/auth/login",
                    json={"email": email, "password": raw_password},
                )
                assert login.status_code == 200
                csrf2 = login.json()["csrf_token"]
                login_token = client.cookies.get("kikiza_session")
                assert login_token is not None and login_token != reg_token

                stale = await client.get(
                    "/api/v1/auth/me", headers={"Cookie": f"kikiza_session={reg_token}"}
                )
                assert stale.status_code == 401

                # 7. Change password revokes old token and mints a fresh session.
                new_pw = "an even stronger passphrase!"
                chg = await client.post(
                    "/api/v1/auth/change-password",
                    json={"current_password": raw_password, "new_password": new_pw},
                    headers={"X-CSRF-Token": csrf2},
                )
                assert chg.status_code == 200
                csrf3 = chg.json()["csrf_token"]
                post_chg_token = client.cookies.get("kikiza_session")
                assert post_chg_token is not None and post_chg_token != login_token

                old_after_chg = await client.get(
                    "/api/v1/auth/me", headers={"Cookie": f"kikiza_session={login_token}"}
                )
                assert old_after_chg.status_code == 401

                # 8. Logout revokes session & clears cookie.
                out = await client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf3})
                assert out.status_code == 204
                me_after_logout = await client.get(
                    "/api/v1/auth/me", headers={"Cookie": f"kikiza_session={post_chg_token}"}
                )
                assert me_after_logout.status_code == 401

                # Confirm secrets never appeared in application logs.
                log_text = caplog.text
                assert raw_password not in log_text
                assert new_pw not in log_text
                assert csrf1 not in log_text
                assert csrf2 not in log_text
                assert reg_token not in log_text
                assert login_token not in log_text

                # Confirm DB stores only hashes, never plaintext password or raw token.
                engine = create_engine(clean_auth_tables)
                try:
                    with Session(engine) as db:
                        user = db.execute(select(User).where(User.email == email)).scalar_one()
                        assert user.password_hash.startswith("$argon2id$")
                        assert raw_password not in user.password_hash
                        assert new_pw not in user.password_hash
                        stored_hashes = [
                            row.token_hash
                            for row in db.execute(select(UserSession)).scalars().all()
                        ]
                        assert hash_sha256(reg_token) in stored_hashes
                        assert reg_token not in stored_hashes
                        assert login_token not in stored_hashes
                finally:
                    engine.dispose()
        finally:
            await db_session.dispose_engine()

    _run_async(_run())


def test_rate_limiting_and_logout_all_and_cleanup(clean_auth_tables: str) -> None:
    cleanup_mod = _load_cleanup_module()

    async def _run() -> None:
        cfg = _test_settings(
            clean_auth_tables,
            kikiza_rl_register_ip_max=2,
            kikiza_rl_register_window_seconds=3600,
        )
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            transport = ASGITransport(app=app)
            async with AsyncClient(
                transport=transport,
                base_url="http://127.0.0.1:3000",
                headers={"Origin": "http://127.0.0.1:3000"},
            ) as client:
                r1 = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "u1@example.edu",
                        "display_name": "U1",
                        "password": "a valid passphrase 1",
                    },
                )
                assert r1.status_code == 201
                r2 = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "u2@example.edu",
                        "display_name": "U2",
                        "password": "a valid passphrase 2",
                    },
                )
                assert r2.status_code == 201
                r3 = await client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "u3@example.edu",
                        "display_name": "U3",
                        "password": "a valid passphrase 3",
                    },
                )
                assert r3.status_code == 429
                assert int(r3.headers["retry-after"]) >= 1

                # Verify logout-all revokes multiple sessions.
                c1 = await client.post(
                    "/api/v1/auth/login",
                    json={"email": "u1@example.edu", "password": "a valid passphrase 1"},
                )
                tok1 = client.cookies.get("kikiza_session")
                c2 = await client.post(
                    "/api/v1/auth/login",
                    json={"email": "u1@example.edu", "password": "a valid passphrase 1"},
                )
                tok2 = client.cookies.get("kikiza_session")
                assert c1.status_code == 200 and c2.status_code == 200
                assert tok1 is not None and tok2 is not None
                out_all = await client.post(
                    "/api/v1/auth/logout-all",
                    headers={"X-CSRF-Token": c2.json()["csrf_token"]},
                )
                assert out_all.status_code == 204
                assert (
                    await client.get(
                        "/api/v1/auth/me", headers={"Cookie": f"kikiza_session={tok1}"}
                    )
                ).status_code == 401
                assert (
                    await client.get(
                        "/api/v1/auth/me", headers={"Cookie": f"kikiza_session={tok2}"}
                    )
                ).status_code == 401
        finally:
            await db_session.dispose_engine()

    _run_async(_run())

    # Test cleanup_auth_state deletes expired/stale rows and preserves active ones.
    engine = create_engine(clean_auth_tables)
    try:
        now = datetime.now(UTC)
        with Session(engine) as db:
            user = db.execute(select(User).where(User.email == "u1@example.edu")).scalar_one()
            active = UserSession(
                user_id=user.id,
                token_hash=hash_sha256("active-" + str(uuid.uuid4())),
                csrf_token="c" * 40,
                created_at=now,
                last_seen_at=now,
                expires_at=now + timedelta(days=7),
            )
            expired = UserSession(
                user_id=user.id,
                token_hash=hash_sha256("expired-" + str(uuid.uuid4())),
                csrf_token="c" * 40,
                created_at=now - timedelta(days=8),
                last_seen_at=now - timedelta(days=8),
                expires_at=now - timedelta(hours=1),
            )
            old_revoked = UserSession(
                user_id=user.id,
                token_hash=hash_sha256("revoked-" + str(uuid.uuid4())),
                csrf_token="c" * 40,
                created_at=now - timedelta(days=40),
                last_seen_at=now - timedelta(days=40),
                expires_at=now + timedelta(days=1),
                revoked_at=now - timedelta(days=31),
            )
            stale_bucket = AuthRateLimitBucket(
                bucket_key=hash_sha256("stale-bucket"),
                window_started_at=now - timedelta(hours=48),
                attempt_count=3,
                locked_until=None,
            )
            active_lock_bucket = AuthRateLimitBucket(
                bucket_key=hash_sha256("active-lock-bucket"),
                window_started_at=now - timedelta(hours=48),
                attempt_count=11,
                locked_until=now + timedelta(minutes=10),
            )
            active_hash = active.token_hash
            expired_hash = expired.token_hash
            old_revoked_hash = old_revoked.token_hash
            stale_key = stale_bucket.bucket_key
            active_lock_key = active_lock_bucket.bucket_key

            db.add_all([active, expired, old_revoked, stale_bucket, active_lock_bucket])
            db.commit()

            result = cleanup_mod.cleanup_auth_state(db, now=now)
            assert result["sessions_deleted"] >= 2
            assert result["rate_limit_buckets_deleted"] == 1

            remaining_session_hashes = {
                s.token_hash for s in db.execute(select(UserSession)).scalars().all()
            }
            assert active_hash in remaining_session_hashes
            assert expired_hash not in remaining_session_hashes
            assert old_revoked_hash not in remaining_session_hashes

            remaining_buckets = {
                b.bucket_key for b in db.execute(select(AuthRateLimitBucket)).scalars().all()
            }
            assert active_lock_key in remaining_buckets
            assert stale_key not in remaining_buckets
    finally:
        engine.dispose()
