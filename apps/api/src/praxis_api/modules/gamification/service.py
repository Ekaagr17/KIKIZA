"""Pure anti-abuse domain logic and service orchestration for gamification."""

import math
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.modules.gamification import repository
from praxis_api.modules.gamification.models import UserGamificationState
from praxis_api.modules.gamification.schemas import (
    AchievementCriteriaKind,
    AchievementItem,
    AchievementsListResponse,
    ChallengeItem,
    ChallengeKind,
    ChallengeMetricKind,
    ChallengesListResponse,
    GamificationProfileResponse,
    LeaderboardEntry,
    LeaderboardResponse,
    XpSourceType,
)

DAILY_XP_CAP = 250
MAX_SINGLE_XP_AWARD = 500
MAX_LEADERBOARD_LIMIT = 50

VALID_XP_SOURCE_TYPES: frozenset[str] = frozenset(
    {
        "topic_complete",
        "practice_correct",
        "assessment_complete",
        "coding_pass",
        "revision_review",
        "challenge_complete",
    }
)

_SOURCE_TO_CHALLENGE_METRIC: dict[str, str] = {
    "practice_correct": "practice_correct",
    "topic_complete": "topics_completed",
    "revision_review": "revision_reviews",
    "coding_pass": "coding_passes",
}


@dataclass(frozen=True, slots=True)
class XpAwardResult:
    """Result returned by ``award_xp_event`` without leaking internal DB models."""

    awarded: bool
    xp_awarded: int
    total_xp: int
    level: int
    current_streak: int
    longest_streak: int
    capped: bool
    duplicate: bool
    unlocked_achievement_codes: tuple[str, ...] = ()
    completed_challenge_codes: tuple[str, ...] = ()


def level_xp_threshold(level: int) -> int:
    """Return cumulative XP required to reach ``level`` (1-indexed).

    Quadratic progressive curve:
      - Level 1: 0 XP
      - Level 2: 100 XP (+100)
      - Level 3: 250 XP (+150)
      - Level 4: 450 XP (+200)
      - Level n: 25 * (n - 1) * (n + 2)
    """
    if level < 1:
        raise ValueError("level must be >= 1")
    n = level - 1
    return 25 * n * (n + 3)


def compute_level(total_xp: int) -> tuple[int, int, int]:
    """Return ``(level, current_level_xp, next_level_xp)`` for ``total_xp``.

    ``current_level_xp`` is the cumulative threshold for ``level`` and
    ``next_level_xp`` is the cumulative threshold required to reach ``level + 1``.
    Uses integer square root to avoid floating-point rounding drift.
    """
    if total_xp < 0:
        raise ValueError("total_xp must be non-negative")

    disc = 9 + (4 * total_xp) // 25
    n = max(0, (math.isqrt(disc) - 3) // 2)
    level = n + 1

    while level_xp_threshold(level + 1) <= total_xp:
        level += 1
    while level > 1 and level_xp_threshold(level) > total_xp:
        level -= 1

    return level, level_xp_threshold(level), level_xp_threshold(level + 1)


def compute_next_streak(
    last_date: date | None,
    current_streak: int,
    longest_streak: int,
    today: date,
) -> tuple[int, int]:
    """Compute ``(next_current_streak, next_longest_streak)`` for UTC ``today``.

    Rules:
      - No prior activity (``last_date is None``): starts streak at 1.
      - Same day (``today == last_date``): preserves ``current_streak``.
      - Backdated/clock-skew day (``today < last_date``): preserves ``current_streak``.
      - Consecutive day (``today == last_date + 1 day``): increments streak by 1.
      - Gap of 2+ days: resets streak to 1.
    """
    if current_streak < 0:
        raise ValueError("current_streak must be non-negative")
    if longest_streak < 0:
        raise ValueError("longest_streak must be non-negative")

    best_so_far = max(longest_streak, current_streak)

    if last_date is None:
        return 1, max(best_so_far, 1)

    delta_days = (today - last_date).days
    if delta_days <= 0:
        return current_streak, best_so_far
    if delta_days == 1:
        next_streak = current_streak + 1
        return next_streak, max(best_so_far, next_streak)
    return 1, max(best_so_far, 1)


def get_period_key(challenge_kind: str, today: date) -> str:
    """Return canonical UTC period key for a daily or weekly challenge."""
    if challenge_kind == "daily":
        return today.isoformat()
    if challenge_kind == "weekly":
        iso_year, iso_week, _ = today.isocalendar()
        return f"{iso_year}-W{iso_week:02d}"
    raise ValueError(f"Unsupported challenge_kind: {challenge_kind!r}")


def _utc_day_bounds(today: date) -> tuple[datetime, datetime]:
    day_start = datetime.combine(today, time.min, tzinfo=UTC)
    return day_start, day_start + timedelta(days=1)


def _validate_award_inputs(
    *,
    source_type: str,
    source_ref_id: str,
    idempotency_key: str,
    base_xp: int,
) -> tuple[str, str]:
    if source_type not in VALID_XP_SOURCE_TYPES:
        raise ValueError(f"Unsupported source_type: {source_type!r}")
    ref = source_ref_id.strip()
    if not ref or len(ref) > 256:
        raise ValueError("source_ref_id must be 1..256 non-blank characters")
    key = idempotency_key.strip()
    if not key or len(key) > 256:
        raise ValueError("idempotency_key must be 1..256 non-blank characters")
    if base_xp < 1 or base_xp > MAX_SINGLE_XP_AWARD:
        raise ValueError(f"base_xp must be between 1 and {MAX_SINGLE_XP_AWARD}")
    return ref, key


async def _unlock_eligible_achievements(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    state: UserGamificationState,
) -> list[str]:
    candidates = await repository.list_locked_active_achievements(session, user_id=user_id)
    if not candidates:
        return []

    metric_cache: dict[str, int] = {}
    unlocked_codes: list[str] = []

    for ach in candidates:
        kind = ach.criteria_kind
        if kind == "xp_total":
            value = state.total_xp
        elif kind == "streak_days":
            value = state.longest_streak
        elif kind == "topics_completed":
            if kind not in metric_cache:
                metric_cache[kind] = await repository.count_user_xp_events_by_source(
                    session, user_id=user_id, source_type="topic_complete"
                )
            value = metric_cache[kind]
        elif kind == "practice_correct":
            if kind not in metric_cache:
                metric_cache[kind] = await repository.count_user_xp_events_by_source(
                    session, user_id=user_id, source_type="practice_correct"
                )
            value = metric_cache[kind]
        elif kind == "challenges_completed":
            if kind not in metric_cache:
                metric_cache[kind] = await repository.count_user_completed_challenges(
                    session, user_id=user_id
                )
            value = metric_cache[kind]
        else:
            continue

        if value >= ach.threshold:
            inserted_id = await repository.unlock_user_achievement_if_new(
                session, user_id=user_id, achievement_id=ach.id
            )
            if inserted_id is not None:
                unlocked_codes.append(ach.code)

    return unlocked_codes


async def _advance_challenges(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    state: UserGamificationState,
    source_type: str,
    today: date,
    now_ts: datetime,
    day_start: datetime,
    day_end: datetime,
    event_created_at: datetime | None,
) -> tuple[list[str], int, bool]:
    """Advance matching active challenges and award completion bonus within daily cap."""
    metric_kind = _SOURCE_TO_CHALLENGE_METRIC.get(source_type)
    if metric_kind is None:
        return [], 0, False

    challenges = await repository.list_active_challenges_by_metric(session, metric_kind=metric_kind)
    if not challenges:
        return [], 0, False

    completed_codes: list[str] = []
    bonus_xp_total = 0
    bonus_capped = False

    for challenge in challenges:
        period_key = get_period_key(challenge.challenge_kind, today)
        newly_completed = await repository.increment_challenge_progress(
            session,
            user_id=user_id,
            challenge=challenge,
            period_key=period_key,
            now=now_ts,
        )
        if not newly_completed:
            continue

        completed_codes.append(challenge.code)
        earned_today = await repository.sum_user_xp_in_window(
            session, user_id=user_id, day_start=day_start, day_end=day_end
        )
        remaining = max(0, DAILY_XP_CAP - earned_today)
        if remaining <= 0:
            bonus_capped = True
            continue

        award_bonus = min(challenge.xp_reward, remaining)
        if award_bonus < challenge.xp_reward:
            bonus_capped = True

        bonus_key = f"challenge_complete:{user_id}:{challenge.id}:{period_key}"
        inserted_bonus_id = await repository.insert_xp_event_if_new(
            session,
            user_id=user_id,
            source_type="challenge_complete",
            source_ref_id=f"{challenge.id}:{period_key}",
            idempotency_key=bonus_key,
            xp_delta=award_bonus,
            created_at=event_created_at,
        )
        if inserted_bonus_id is not None:
            state.total_xp += award_bonus
            new_level, _, _ = compute_level(state.total_xp)
            state.level = new_level
            bonus_xp_total += award_bonus

    return completed_codes, bonus_xp_total, bonus_capped


async def award_xp_event(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    source_type: XpSourceType,
    source_ref_id: str,
    idempotency_key: str,
    base_xp: int,
    today_utc: date | None = None,
) -> XpAwardResult:
    """Award server-authoritative XP atomically inside the caller's transaction.

    Guarantees:
      - Locks ``user_gamification_state`` for ``user_id`` to serialize daily cap
        and streak updates under concurrent requests.
      - Enforces ``idempotency_key`` uniqueness via ``ON CONFLICT DO NOTHING``.
      - Enforces ``DAILY_XP_CAP`` (250 XP/UTC day) server-side before inserting.
      - Does NOT call ``session.commit()`` so callers can bundle XP awards
        atomically with domain writes (progress, practice, assessment, revision).
    """
    ref, key = _validate_award_inputs(
        source_type=source_type,
        source_ref_id=source_ref_id,
        idempotency_key=idempotency_key,
        base_xp=base_xp,
    )

    now_utc = datetime.now(UTC)
    effective_today = today_utc if today_utc is not None else now_utc.date()
    day_start, day_end = _utc_day_bounds(effective_today)
    event_created_at: datetime | None = (
        datetime.combine(today_utc, now_utc.timetz()) if today_utc is not None else None
    )

    state = await repository.ensure_and_lock_user_state(session, user_id=user_id)

    # Check idempotency before daily cap so retries after hitting the cap report duplicate=True.
    if await repository.xp_event_exists_by_idempotency_key(session, idempotency_key=key):
        return XpAwardResult(
            awarded=False,
            xp_awarded=0,
            total_xp=state.total_xp,
            level=state.level,
            current_streak=state.current_streak,
            longest_streak=state.longest_streak,
            capped=False,
            duplicate=True,
        )

    earned_today = await repository.sum_user_xp_in_window(
        session, user_id=user_id, day_start=day_start, day_end=day_end
    )
    remaining_today = max(0, DAILY_XP_CAP - earned_today)
    if remaining_today <= 0:
        return XpAwardResult(
            awarded=False,
            xp_awarded=0,
            total_xp=state.total_xp,
            level=state.level,
            current_streak=state.current_streak,
            longest_streak=state.longest_streak,
            capped=True,
            duplicate=False,
        )

    awarded_xp = min(base_xp, remaining_today)
    was_capped = awarded_xp < base_xp

    inserted_id = await repository.insert_xp_event_if_new(
        session,
        user_id=user_id,
        source_type=source_type,
        source_ref_id=ref,
        idempotency_key=key,
        xp_delta=awarded_xp,
        created_at=event_created_at,
    )
    if inserted_id is None:
        return XpAwardResult(
            awarded=False,
            xp_awarded=0,
            total_xp=state.total_xp,
            level=state.level,
            current_streak=state.current_streak,
            longest_streak=state.longest_streak,
            capped=False,
            duplicate=True,
        )

    state.total_xp += awarded_xp
    new_level, _, _ = compute_level(state.total_xp)
    state.level = new_level

    next_current, next_longest = compute_next_streak(
        state.last_activity_date,
        state.current_streak,
        state.longest_streak,
        effective_today,
    )
    state.current_streak = next_current
    state.longest_streak = next_longest
    if state.last_activity_date is None or effective_today > state.last_activity_date:
        state.last_activity_date = effective_today

    await session.flush()

    completed_challenges: list[str] = []
    bonus_xp = 0
    bonus_capped = False
    if source_type != "challenge_complete":
        completed_challenges, bonus_xp, bonus_capped = await _advance_challenges(
            session,
            user_id=user_id,
            state=state,
            source_type=source_type,
            today=effective_today,
            now_ts=event_created_at if event_created_at is not None else now_utc,
            day_start=day_start,
            day_end=day_end,
            event_created_at=event_created_at,
        )
        await session.flush()

    unlocked_achievements = await _unlock_eligible_achievements(
        session, user_id=user_id, state=state
    )
    await session.flush()

    return XpAwardResult(
        awarded=True,
        xp_awarded=awarded_xp + bonus_xp,
        total_xp=state.total_xp,
        level=state.level,
        current_streak=state.current_streak,
        longest_streak=state.longest_streak,
        capped=was_capped or bonus_capped,
        duplicate=False,
        unlocked_achievement_codes=tuple(unlocked_achievements),
        completed_challenge_codes=tuple(completed_challenges),
    )


def _build_profile_response(
    state: UserGamificationState | None,
    *,
    today_xp_earned: int,
) -> GamificationProfileResponse:
    total_xp = state.total_xp if state is not None else 0
    current_streak = state.current_streak if state is not None else 0
    longest_streak = state.longest_streak if state is not None else 0
    last_activity_date = state.last_activity_date if state is not None else None
    leaderboard_opt_in = state.leaderboard_opt_in if state is not None else False

    level, current_level_xp, next_level_xp = compute_level(total_xp)
    return GamificationProfileResponse(
        total_xp=total_xp,
        level=level,
        current_level_xp=current_level_xp,
        next_level_xp=next_level_xp,
        xp_into_level=total_xp - current_level_xp,
        xp_for_next_level=next_level_xp - current_level_xp,
        current_streak=current_streak,
        longest_streak=longest_streak,
        last_activity_date=last_activity_date,
        leaderboard_opt_in=leaderboard_opt_in,
        today_xp_earned=today_xp_earned,
        daily_xp_cap=DAILY_XP_CAP,
    )


async def get_profile(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    today_utc: date | None = None,
) -> GamificationProfileResponse:
    effective_today = today_utc if today_utc is not None else datetime.now(UTC).date()
    day_start, day_end = _utc_day_bounds(effective_today)

    state = await repository.get_user_state(session, user_id=user_id)
    today_xp = await repository.sum_user_xp_in_window(
        session, user_id=user_id, day_start=day_start, day_end=day_end
    )
    return _build_profile_response(state, today_xp_earned=today_xp)


async def update_preferences(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    leaderboard_opt_in: bool,
    today_utc: date | None = None,
) -> GamificationProfileResponse:
    effective_today = today_utc if today_utc is not None else datetime.now(UTC).date()
    day_start, day_end = _utc_day_bounds(effective_today)

    state = await repository.set_leaderboard_opt_in(
        session, user_id=user_id, opt_in=leaderboard_opt_in
    )
    await session.commit()
    today_xp = await repository.sum_user_xp_in_window(
        session, user_id=user_id, day_start=day_start, day_end=day_end
    )
    return _build_profile_response(state, today_xp_earned=today_xp)


async def list_achievements(
    session: AsyncSession, *, user_id: uuid.UUID
) -> AchievementsListResponse:
    rows = await repository.list_active_achievements_with_user_status(session, user_id=user_id)
    items = [
        AchievementItem(
            code=ach.code,
            title=ach.title,
            description=ach.description,
            criteria_kind=cast(AchievementCriteriaKind, ach.criteria_kind),
            threshold=ach.threshold,
            xp_reward=ach.xp_reward,
            unlocked=unlocked_at is not None,
            unlocked_at=unlocked_at,
        )
        for ach, unlocked_at in rows
    ]
    unlocked_count = sum(1 for item in items if item.unlocked)
    return AchievementsListResponse(
        unlocked_count=unlocked_count,
        total_count=len(items),
        items=items,
    )


async def list_challenges(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    today_utc: date | None = None,
) -> ChallengesListResponse:
    effective_today = today_utc if today_utc is not None else datetime.now(UTC).date()
    challenges = await repository.list_active_challenges(session)
    period_by_id = {ch.id: get_period_key(ch.challenge_kind, effective_today) for ch in challenges}
    progress_map = await repository.get_user_challenge_progress_map(
        session,
        user_id=user_id,
        period_keys=set(period_by_id.values()),
    )

    items: list[ChallengeItem] = []
    for ch in challenges:
        period_key = period_by_id[ch.id]
        prog = progress_map.get((ch.id, period_key))
        items.append(
            ChallengeItem(
                code=ch.code,
                title=ch.title,
                description=ch.description,
                challenge_kind=cast(ChallengeKind, ch.challenge_kind),
                metric_kind=cast(ChallengeMetricKind, ch.metric_kind),
                period_key=period_key,
                target_count=ch.target_count,
                progress_count=prog.progress_count if prog is not None else 0,
                xp_reward=ch.xp_reward,
                completed=prog is not None and prog.completed_at is not None,
                completed_at=prog.completed_at if prog is not None else None,
            )
        )

    completed_count = sum(1 for item in items if item.completed)
    return ChallengesListResponse(
        completed_count=completed_count,
        total_count=len(items),
        items=items,
    )


async def get_leaderboard(session: AsyncSession, *, limit: int = 20) -> LeaderboardResponse:
    if limit < 1 or limit > MAX_LEADERBOARD_LIMIT:
        raise ValueError(f"limit must be between 1 and {MAX_LEADERBOARD_LIMIT}")

    rows = await repository.list_leaderboard_rows(session, limit=limit)
    entries = [
        LeaderboardEntry(
            rank=idx,
            display_name=display_name,
            level=level,
            total_xp=total_xp,
            current_streak=current_streak,
        )
        for idx, (display_name, level, total_xp, current_streak) in enumerate(rows, start=1)
    ]
    return LeaderboardResponse(limit=limit, entries=entries)
