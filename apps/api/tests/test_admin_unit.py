"""Unit security tests for admin RBAC guard."""

import uuid
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from praxis_api.modules.admin.router import require_admin_user


def _fake_ctx(role: str) -> object:
    return SimpleNamespace(
        user=SimpleNamespace(id=uuid.uuid4(), role=role, is_active=True),
        session=SimpleNamespace(id=uuid.uuid4()),
    )


def test_require_admin_user_rejects_student_with_403() -> None:
    with pytest.raises(HTTPException) as exc_info:
        require_admin_user(_fake_ctx("student"))  # type: ignore[arg-type]
    assert exc_info.value.status_code == 403


def test_require_admin_user_allows_admin_role() -> None:
    ctx = _fake_ctx("admin")
    assert require_admin_user(ctx) is ctx  # type: ignore[arg-type]
