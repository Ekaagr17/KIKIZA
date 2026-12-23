"""Unit tests for auth settings, password policy, cookie flags, and Argon2 concurrency bounds."""

import asyncio
import uuid

import pytest
from fastapi import Response
from pydantic import ValidationError

from praxis_api.core.config import Settings
from praxis_api.modules.auth.dependencies import AuthenticatedContext, set_session_cookie
from praxis_api.modules.auth.models import User, UserSession
from praxis_api.modules.auth.schemas import (
    LoginRequest,
    RegisterRequest,
    UpdateProfileRequest,
)
from praxis_api.modules.auth.security import (
    AuthCapacityError,
    PasswordService,
    verify_csrf_token,
)
from praxis_api.modules.practice.models import PracticeQuestion
from praxis_api.modules.practice.schemas import AttemptSubmitRequest
from praxis_api.modules.progress.schemas import TopicProgressUpdateRequest


def test_production_requires_secure_cookie_and_https_origins() -> None:
    with pytest.raises(ValidationError, match="PRAXIS_COOKIE_SECURE"):
        Settings(
            _env_file=None,
            praxis_env="production",
            praxis_cookie_secure=False,
            praxis_cors_origins="https://praxis.example.edu",
        )

    with pytest.raises(ValidationError, match="https://"):
        Settings(
            _env_file=None,
            praxis_env="production",
            praxis_cookie_secure=True,
            praxis_cors_origins="http://praxis.example.edu",
        )

    with pytest.raises(ValidationError, match="https://"):
        Settings(
            _env_file=None,
            praxis_env="production",
            praxis_cookie_secure=True,
            praxis_cors_origins="*",
        )

    ok = Settings(
        _env_file=None,
        praxis_env="production",
        praxis_cookie_secure=True,
        praxis_cors_origins="https://praxis.example.edu",
    )
    assert ok.session_cookie_name == "__Host-praxis_session"


def test_host_prefix_cookie_attributes_have_no_domain() -> None:
    cfg = Settings(
        _env_file=None,
        praxis_env="production",
        praxis_cookie_secure=True,
        praxis_cors_origins="https://praxis.example.edu",
    )
    resp = Response()
    set_session_cookie(resp, "opaque-test-token", cfg)
    header = resp.headers["set-cookie"]

    assert header.startswith("__Host-praxis_session=opaque-test-token")
    assert "HttpOnly" in header
    assert "Secure" in header
    assert "Path=/" in header
    assert "SameSite=lax" in header
    assert "Domain=" not in header


def test_password_length_policy_and_unicode_passphrase() -> None:
    with pytest.raises(ValidationError):
        RegisterRequest(email="a@b.edu", display_name="A", password="short")  # 5 chars
    with pytest.raises(ValidationError):
        RegisterRequest(email="a@b.edu", display_name="A", password="x" * 11)
    with pytest.raises(ValidationError):
        RegisterRequest(email="a@b.edu", display_name="A", password="x" * 129)

    req = RegisterRequest(
        email="  Student@Example.EDU ",
        display_name="  Ada Lovelace  ",
        password="càfé naïve — passphrase",
    )
    assert req.email == "student@example.edu"
    assert req.display_name == "Ada Lovelace"


def test_request_schemas_forbid_extra_fields_preventing_escalation() -> None:
    with pytest.raises(ValidationError):
        RegisterRequest.model_validate(
            {
                "email": "a@b.edu",
                "display_name": "Ada",
                "password": "twelve char pass",
                "role": "admin",
            }
        )
    with pytest.raises(ValidationError):
        LoginRequest.model_validate({"email": "a@b.edu", "password": "pw", "is_active": True})
    with pytest.raises(ValidationError):
        UpdateProfileRequest.model_validate({"display_name": "Ada", "role": "admin"})
    with pytest.raises(ValidationError):
        AttemptSubmitRequest.model_validate(
            {"selected_option_index": 1, "user_id": str(uuid.uuid4())}
        )
    with pytest.raises(ValidationError):
        TopicProgressUpdateRequest.model_validate(
            {"status": "completed", "user_id": str(uuid.uuid4())}
        )


def test_csrf_comparison_and_secret_redacted_reprs() -> None:
    assert verify_csrf_token("abc123", "abc123") is True
    assert verify_csrf_token("abc123", "abc124") is False
    assert verify_csrf_token("abc123", None) is False

    u = User(
        id=uuid.uuid4(), email="a@b.edu", display_name="Ada", password_hash="SUPER_SECRET_HASH"
    )
    s = UserSession(
        id=uuid.uuid4(),
        user_id=u.id,
        token_hash="a" * 64,
        csrf_token="CSRF_SUPER_SECRET_TOKEN_0123456789",
    )
    q = PracticeQuestion(
        id=uuid.uuid4(),
        topic_id=uuid.uuid4(),
        code="q1",
        prompt="?",
        options_json=["a", "b"],
        correct_option_index=1,
        explanation="SECRET_EXPLANATION",
        sequence_order=0,
        origin_kind="demo",
        status="published",
    )
    ctx = AuthenticatedContext(user=u, session=s)

    assert "SUPER_SECRET_HASH" not in repr(u)
    assert "a" * 64 not in repr(s)
    assert "CSRF_SUPER_SECRET_TOKEN" not in repr(s)
    assert "SECRET_EXPLANATION" not in repr(q)
    assert "CSRF_SUPER_SECRET_TOKEN" not in repr(ctx)


def test_argon2_bounded_concurrency_rejects_when_saturated() -> None:
    cfg = Settings(
        _env_file=None,
        praxis_argon2_memory_kib=19456,
        praxis_argon2_time_cost=2,
        praxis_argon2_parallelism=1,
        praxis_argon2_max_concurrent=1,
        praxis_argon2_wait_timeout_seconds=0.06,
    )
    svc = PasswordService(cfg)

    async def _run() -> bool:
        await svc._semaphore.acquire()
        try:
            with pytest.raises(AuthCapacityError):
                await svc.hash_password("twelve character test pass")
            return True
        finally:
            svc._semaphore.release()

    assert asyncio.run(_run()) is True
