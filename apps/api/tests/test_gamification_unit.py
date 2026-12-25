"""Unit tests for gamification pure logic, anti-abuse guards, privacy schemas, and OpenAPI."""

import uuid
from datetime import date, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.db.base import Base
from praxis_api.modules.auth.dependencies import require_csrf_user, require_current_user
from praxis_api.modules.gamification import (
    DAILY_XP_CAP,
    MAX_SINGLE_XP_AWARD,
    award_xp_event,
    compute_level,
    compute_next_streak,
    get_period_key,
    router,
)
from praxis_api.modules.gamification import service as gamification_service
from praxis_api.modules.gamification.models import UserGamificationState, XpEvent
from praxis_api.modules.gamification.schemas import (
    GamificationPreferencesRequest,
    LeaderboardEntry,
)


def test_level_curve_quadratic_thresholds_and_invariants() -> None:
    assert gamification_service.level_xp_threshold(1) == 0
    assert gamification_service.level_xp_threshold(2) == 100
    assert gamification_service.level_xp_threshold(3) == 250
    assert gamification_service.level_xp_threshold(4) == 450
    assert gamification_service.level_xp_threshold(5) == 700

    assert compute_level(0) == (1, 0, 100)
    assert compute_level(99) == (1, 0, 100)
    assert compute_level(100) == (2, 100, 250)
    assert compute_level(249) == (2, 100, 250)
    assert compute_level(250) == (3, 250, 450)
    assert compute_level(449) == (3, 250, 450)
    assert compute_level(450) == (4, 450, 700)
    assert compute_level(700) == (5, 700, 1000)

    # Check invariant across a wide span including large XP values
    for xp in (*range(0, 1200, 17), 5000, 25_000, 1_000_000):
        lvl, curr_floor, next_floor = compute_level(xp)
        assert lvl >= 1
        assert curr_floor <= xp < next_floor

    with pytest.raises(ValueError, match="non-negative"):
        compute_level(-1)
    with pytest.raises(ValueError, match=">= 1"):
        gamification_service.level_xp_threshold(0)


def test_streak_transitions_and_longest_invariant() -> None:
    today = date(2026, 12, 24)

    # First activity ever
    assert compute_next_streak(None, 0, 0, today) == (1, 1)
    # First activity with historical longest preserved
    assert compute_next_streak(None, 0, 5, today) == (1, 5)
    # Same day keeps streak unchanged
    assert compute_next_streak(today, 3, 5, today) == (3, 5)
    assert compute_next_streak(today, 0, 0, today) == (0, 0)
    # Backdated / clock-skew day keeps streak unchanged
    assert compute_next_streak(date(2026, 12, 25), 4, 4, today) == (4, 4)
    # Consecutive day increments current and updates longest when beaten
    assert compute_next_streak(date(2026, 12, 23), 3, 3, today) == (4, 4)
    assert compute_next_streak(date(2026, 12, 23), 1, 5, today) == (2, 5)
    # Gap of 2+ days resets current to 1 while preserving longest
    assert compute_next_streak(date(2026, 12, 22), 6, 6, today) == (1, 6)
    assert compute_next_streak(date(2026, 11, 1), 2, 10, today) == (1, 10)

    with pytest.raises(ValueError, match="current_streak"):
        compute_next_streak(today, -1, 0, today)
    with pytest.raises(ValueError, match="longest_streak"):
        compute_next_streak(today, 0, -1, today)


def test_period_key_formatting() -> None:
    d = date(2026, 12, 24)
    assert get_period_key("daily", d) == "2026-12-24"
    assert get_period_key("weekly", d) == "2026-W52"
    with pytest.raises(ValueError, match="Unsupported challenge_kind"):
        get_period_key("monthly", d)


def test_anti_abuse_constants_and_input_validation() -> None:
    assert DAILY_XP_CAP == 250
    assert MAX_SINGLE_XP_AWARD == 500

    assert gamification_service._validate_award_inputs(
        source_type="topic_complete",
        source_ref_id="  topic-1  ",
        idempotency_key="  key-1  ",
        base_xp=50,
    ) == ("topic-1", "key-1")

    with pytest.raises(ValueError, match="source_type"):
        gamification_service._validate_award_inputs(
            source_type="admin_grant",
            source_ref_id="x",
            idempotency_key="k",
            base_xp=10,
        )
    with pytest.raises(ValueError, match="source_ref_id"):
        gamification_service._validate_award_inputs(
            source_type="topic_complete",
            source_ref_id="   ",
            idempotency_key="k",
            base_xp=10,
        )
    with pytest.raises(ValueError, match="idempotency_key"):
        gamification_service._validate_award_inputs(
            source_type="topic_complete",
            source_ref_id="ref",
            idempotency_key="k" * 257,
            base_xp=10,
        )
    for bad_xp in (0, -5, 501):
        with pytest.raises(ValueError, match="base_xp"):
            gamification_service._validate_award_inputs(
                source_type="topic_complete",
                source_ref_id="ref",
                idempotency_key="k",
                base_xp=bad_xp,
            )


def test_preferences_schema_forbids_xp_and_identity_tampering() -> None:
    ok_on = GamificationPreferencesRequest(leaderboard_opt_in=True)
    ok_off = GamificationPreferencesRequest(leaderboard_opt_in=False)
    assert ok_on.leaderboard_opt_in is True
    assert ok_off.leaderboard_opt_in is False

    tampered_payloads: list[dict[str, Any]] = [
        {"leaderboard_opt_in": True, "total_xp": 99999},
        {"leaderboard_opt_in": True, "level": 99},
        {"leaderboard_opt_in": True, "current_streak": 365},
        {"leaderboard_opt_in": True, "longest_streak": 365},
        {"leaderboard_opt_in": True, "xp_delta": 500},
        {"leaderboard_opt_in": True, "user_id": str(uuid.uuid4())},
        {"leaderboard_opt_in": True, "role": "admin"},
    ]
    for payload in tampered_payloads:
        with pytest.raises(ValidationError):
            GamificationPreferencesRequest.model_validate(payload)


def test_leaderboard_schema_is_privacy_safe() -> None:
    assert set(LeaderboardEntry.model_fields.keys()) == {
        "rank",
        "display_name",
        "level",
        "total_xp",
        "current_streak",
    }
    entry = LeaderboardEntry(
        rank=1,
        display_name="Ada Lovelace",
        level=4,
        total_xp=520,
        current_streak=7,
    )
    dumped = entry.model_dump()
    for forbidden in ("email", "user_id", "id", "password_hash", "role", "leaderboard_opt_in"):
        assert forbidden not in dumped

    for forbidden_key in ("email", "user_id", "password_hash"):
        with pytest.raises(ValidationError):
            LeaderboardEntry.model_validate({**dumped, forbidden_key: "secret"})


def test_openapi_routes_auth_dependencies_and_constraints() -> None:
    app = FastAPI()
    app.include_router(router)
    schema = app.openapi()
    paths = schema["paths"]

    expected_routes = {
        "/gamification/me": ("get", require_current_user),
        "/gamification/me/preferences": ("patch", require_csrf_user),
        "/gamification/achievements": ("get", require_current_user),
        "/gamification/challenges": ("get", require_current_user),
        "/gamification/leaderboard": ("get", require_current_user),
    }

    for path, (method, _) in expected_routes.items():
        assert path in paths, f"Missing path {path}"
        assert method in paths[path], f"Missing {method.upper()} on {path}"

    # Verify actual route dependency wiring (not just OpenAPI output)
    for route in app.routes:
        path = getattr(route, "path", None)
        if path in expected_routes:
            _, expected_dep = expected_routes[path]
            dep_calls = {dep.call for dep in route.dependant.dependencies}
            assert expected_dep in dep_calls, f"{path} missing dependency {expected_dep}"

    # Verify leaderboard limit parameter bounds
    lb_params = paths["/gamification/leaderboard"]["get"]["parameters"]
    limit_param = next(p for p in lb_params if p["name"] == "limit")
    assert limit_param["schema"]["minimum"] == 1
    assert limit_param["schema"]["maximum"] == 50

    # Verify OpenAPI component schemas enforce privacy & extra=forbid
    components = schema["components"]["schemas"]
    lb_props = set(components["LeaderboardEntry"]["properties"].keys())
    assert lb_props == {"rank", "display_name", "level", "total_xp", "current_streak"}
    assert components["GamificationPreferencesRequest"]["additionalProperties"] is False


def test_models_registered_with_explicit_constraints_and_redacted_repr() -> None:
    expected_tables = {
        "xp_events",
        "user_gamification_state",
        "achievements",
        "user_achievements",
        "challenges",
        "user_challenge_progress",
    }
    assert expected_tables.issubset(set(Base.metadata.tables.keys()))

    xp_ev = XpEvent(
        id=uuid.uuid4(),
        user_id=uuid.uuid4(),
        source_type="topic_complete",
        source_ref_id="t-1",
        idempotency_key="SECRET_IDEM_KEY",
        xp_delta=50,
    )
    uid = uuid.uuid4()
    state = UserGamificationState(
        user_id=uid,
        total_xp=120,
        level=2,
        current_streak=3,
        longest_streak=5,
        leaderboard_opt_in=False,
    )
    assert "SECRET_IDEM_KEY" not in repr(xp_ev)
    assert str(uid) not in repr(state)

    xp_table = Base.metadata.tables["xp_events"]
    assert "ix_xp_events_user_created" in {idx.name for idx in xp_table.indexes}
    assert "ck_xp_events_xp_delta_range" in {c.name for c in xp_table.constraints}
    assert "ck_xp_events_source_type_valid" in {c.name for c in xp_table.constraints}

    ua_table = Base.metadata.tables["user_achievements"]
    assert "uq_user_achievements_user_achievement" in {c.name for c in ua_table.constraints}

    ucp_table = Base.metadata.tables["user_challenge_progress"]
    assert "uq_user_challenge_progress_user_challenge_period" in {
        c.name for c in ucp_table.constraints
    }


class _FakeSession:
    def __init__(self) -> None:
        self.flushed = 0

    async def flush(self) -> None:
        self.flushed += 1


async def test_award_xp_event_cap_clamping_and_duplicate_semantics(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    uid = uuid.uuid4()
    day = date(2026, 12, 24)
    state = UserGamificationState(
        user_id=uid,
        total_xp=220,
        level=2,
        current_streak=2,
        longest_streak=2,
        last_activity_date=date(2026, 12, 23),
        leaderboard_opt_in=False,
    )
    inserted_keys: set[str] = set()
    earned_today = 220

    async def fake_lock(_session: AsyncSession, *, user_id: uuid.UUID) -> UserGamificationState:
        assert user_id == uid
        return state

    async def fake_exists(_session: AsyncSession, *, idempotency_key: str) -> bool:
        return idempotency_key in inserted_keys

    async def fake_sum(
        _session: AsyncSession, *, user_id: uuid.UUID, day_start: datetime, day_end: datetime
    ) -> int:
        assert (day_end - day_start).days == 1
        return earned_today

    async def fake_insert(
        _session: AsyncSession,
        *,
        user_id: uuid.UUID,
        source_type: str,
        source_ref_id: str,
        idempotency_key: str,
        xp_delta: int,
        created_at: datetime | None = None,
    ) -> uuid.UUID | None:
        nonlocal earned_today
        if idempotency_key in inserted_keys:
            return None
        inserted_keys.add(idempotency_key)
        earned_today += xp_delta
        return uuid.uuid4()

    async def fake_challenges(*_args: Any, **_kwargs: Any) -> list[Any]:
        return []

    async def fake_locked_ach(*_args: Any, **_kwargs: Any) -> list[Any]:
        return []

    monkeypatch.setattr(gamification_service.repository, "ensure_and_lock_user_state", fake_lock)
    monkeypatch.setattr(
        gamification_service.repository, "xp_event_exists_by_idempotency_key", fake_exists
    )
    monkeypatch.setattr(gamification_service.repository, "sum_user_xp_in_window", fake_sum)
    monkeypatch.setattr(gamification_service.repository, "insert_xp_event_if_new", fake_insert)
    monkeypatch.setattr(
        gamification_service.repository, "list_active_challenges_by_metric", fake_challenges
    )
    monkeypatch.setattr(
        gamification_service.repository, "list_locked_active_achievements", fake_locked_ach
    )

    session = _FakeSession()

    # 1) Partial cap clamping: earned 220 + base 50 -> awards only 30, hits cap 250, levels up to 3
    res1 = await award_xp_event(
        session,  # type: ignore[arg-type]
        user_id=uid,
        source_type="topic_complete",
        source_ref_id="topic-1",
        idempotency_key="key-1",
        base_xp=50,
        today_utc=day,
    )
    assert res1.awarded is True
    assert res1.xp_awarded == 30
    assert res1.capped is True
    assert res1.duplicate is False
    assert res1.total_xp == 250
    assert res1.level == 3
    assert res1.current_streak == 3
    assert res1.longest_streak == 3
    assert state.last_activity_date == day

    # 2) Retry of key-1 after hitting daily cap MUST report duplicate=True (not capped=True)
    res_dup = await award_xp_event(
        session,  # type: ignore[arg-type]
        user_id=uid,
        source_type="topic_complete",
        source_ref_id="topic-1",
        idempotency_key="key-1",
        base_xp=50,
        today_utc=day,
    )
    assert res_dup.awarded is False
    assert res_dup.duplicate is True
    assert res_dup.capped is False
    assert res_dup.xp_awarded == 0
    assert res_dup.total_xp == 250

    # 3) New key after hitting daily cap MUST report capped=True and insert nothing
    res_cap = await award_xp_event(
        session,  # type: ignore[arg-type]
        user_id=uid,
        source_type="practice_correct",
        source_ref_id="q-9",
        idempotency_key="key-2",
        base_xp=20,
        today_utc=day,
    )
    assert res_cap.awarded is False
    assert res_cap.capped is True
    assert res_cap.duplicate is False
    assert res_cap.xp_awarded == 0
    assert "key-2" not in inserted_keys
