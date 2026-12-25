"""PostgreSQL repository layer for gamification, strictly scoped by ``user_id``.

The leaderboard query intentionally selects only non-PII display columns from
users who have explicitly opted in (``leaderboard_opt_in = true``).
"""

import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.modules.auth.models import User
from praxis_api.modules.gamification.models import (
    Achievement,
    Challenge,
    UserAchievement,
    UserChallengeProgress,
    UserGamificationState,
    XpEvent,
)


async def ensure_and_lock_user_state(
    session: AsyncSession, *, user_id: uuid.UUID
) -> UserGamificationState:
    """Create the user's state row if missing and acquire a row-level lock."""
    insert_stmt = (
        pg_insert(UserGamificationState)
        .values(user_id=user_id)
        .on_conflict_do_nothing(index_elements=["user_id"])
    )
    await session.execute(insert_stmt)

    select_stmt = (
        select(UserGamificationState)
        .where(UserGamificationState.user_id == user_id)
        .with_for_update()
    )
    return (await session.execute(select_stmt)).scalar_one()


async def get_user_state(
    session: AsyncSession, *, user_id: uuid.UUID
) -> UserGamificationState | None:
    stmt = select(UserGamificationState).where(UserGamificationState.user_id == user_id)
    return (await session.execute(stmt)).scalar_one_or_none()


async def set_leaderboard_opt_in(
    session: AsyncSession, *, user_id: uuid.UUID, opt_in: bool
) -> UserGamificationState:
    state = await ensure_and_lock_user_state(session, user_id=user_id)
    state.leaderboard_opt_in = opt_in
    await session.flush()
    return state


async def xp_event_exists_by_idempotency_key(
    session: AsyncSession, *, idempotency_key: str
) -> bool:
    stmt = select(XpEvent.id).where(XpEvent.idempotency_key == idempotency_key).limit(1)
    return (await session.execute(stmt)).scalar_one_or_none() is not None


async def sum_user_xp_in_window(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    day_start: datetime,
    day_end: datetime,
) -> int:
    stmt = select(func.coalesce(func.sum(XpEvent.xp_delta), 0)).where(
        XpEvent.user_id == user_id,
        XpEvent.created_at >= day_start,
        XpEvent.created_at < day_end,
    )
    return int((await session.execute(stmt)).scalar_one())


async def insert_xp_event_if_new(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    source_type: str,
    source_ref_id: str,
    idempotency_key: str,
    xp_delta: int,
    created_at: datetime | None = None,
) -> uuid.UUID | None:
    """Insert an XP ledger row idempotently using ``ON CONFLICT DO NOTHING``."""
    values: dict[str, object] = {
        "user_id": user_id,
        "source_type": source_type,
        "source_ref_id": source_ref_id,
        "idempotency_key": idempotency_key,
        "xp_delta": xp_delta,
    }
    if created_at is not None:
        values["created_at"] = created_at

    stmt = (
        pg_insert(XpEvent)
        .values(**values)
        .on_conflict_do_nothing(index_elements=["idempotency_key"])
        .returning(XpEvent.id)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def list_active_achievements_with_user_status(
    session: AsyncSession, *, user_id: uuid.UUID
) -> list[tuple[Achievement, datetime | None]]:
    stmt = (
        select(Achievement, UserAchievement.unlocked_at)
        .outerjoin(
            UserAchievement,
            (UserAchievement.achievement_id == Achievement.id)
            & (UserAchievement.user_id == user_id),
        )
        .where(Achievement.is_active.is_(True))
        .order_by(Achievement.criteria_kind.asc(), Achievement.threshold.asc(), Achievement.code)
    )
    return [(row[0], row[1]) for row in (await session.execute(stmt)).all()]


async def list_locked_active_achievements(
    session: AsyncSession, *, user_id: uuid.UUID
) -> list[Achievement]:
    unlocked_subq = select(UserAchievement.achievement_id).where(UserAchievement.user_id == user_id)
    stmt = (
        select(Achievement)
        .where(
            Achievement.is_active.is_(True),
            Achievement.id.not_in(unlocked_subq),
        )
        .order_by(Achievement.criteria_kind.asc(), Achievement.threshold.asc(), Achievement.code)
    )
    return list((await session.execute(stmt)).scalars().all())


async def unlock_user_achievement_if_new(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    achievement_id: uuid.UUID,
) -> uuid.UUID | None:
    stmt = (
        pg_insert(UserAchievement)
        .values(user_id=user_id, achievement_id=achievement_id)
        .on_conflict_do_nothing(index_elements=["user_id", "achievement_id"])
        .returning(UserAchievement.id)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def count_user_xp_events_by_source(
    session: AsyncSession, *, user_id: uuid.UUID, source_type: str
) -> int:
    stmt = select(func.count(XpEvent.id)).where(
        XpEvent.user_id == user_id,
        XpEvent.source_type == source_type,
    )
    return int((await session.execute(stmt)).scalar_one())


async def count_user_completed_challenges(session: AsyncSession, *, user_id: uuid.UUID) -> int:
    stmt = select(func.count(UserChallengeProgress.id)).where(
        UserChallengeProgress.user_id == user_id,
        UserChallengeProgress.completed_at.is_not(None),
    )
    return int((await session.execute(stmt)).scalar_one())


async def list_active_challenges(session: AsyncSession) -> list[Challenge]:
    stmt = (
        select(Challenge)
        .where(Challenge.is_active.is_(True))
        .order_by(Challenge.challenge_kind.asc(), Challenge.code.asc())
    )
    return list((await session.execute(stmt)).scalars().all())


async def list_active_challenges_by_metric(
    session: AsyncSession, *, metric_kind: str
) -> list[Challenge]:
    stmt = (
        select(Challenge)
        .where(Challenge.is_active.is_(True), Challenge.metric_kind == metric_kind)
        .order_by(Challenge.challenge_kind.asc(), Challenge.code.asc())
    )
    return list((await session.execute(stmt)).scalars().all())


async def get_user_challenge_progress_map(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    period_keys: set[str],
) -> dict[tuple[uuid.UUID, str], UserChallengeProgress]:
    if not period_keys:
        return {}
    stmt = select(UserChallengeProgress).where(
        UserChallengeProgress.user_id == user_id,
        UserChallengeProgress.period_key.in_(period_keys),
    )
    rows = (await session.execute(stmt)).scalars().all()
    return {(row.challenge_id, row.period_key): row for row in rows}


async def increment_challenge_progress(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    challenge: Challenge,
    period_key: str,
    now: datetime,
) -> bool:
    """Increment progress by 1; return True only on the transition to completed."""
    insert_stmt = (
        pg_insert(UserChallengeProgress)
        .values(
            user_id=user_id,
            challenge_id=challenge.id,
            period_key=period_key,
            progress_count=0,
            completed_at=None,
        )
        .on_conflict_do_nothing(index_elements=["user_id", "challenge_id", "period_key"])
    )
    await session.execute(insert_stmt)

    select_stmt = (
        select(UserChallengeProgress)
        .where(
            UserChallengeProgress.user_id == user_id,
            UserChallengeProgress.challenge_id == challenge.id,
            UserChallengeProgress.period_key == period_key,
        )
        .with_for_update()
    )
    row = (await session.execute(select_stmt)).scalar_one()
    row.progress_count += 1
    newly_completed = False
    if row.completed_at is None and row.progress_count >= challenge.target_count:
        row.completed_at = now
        newly_completed = True
    await session.flush()
    return newly_completed


async def list_leaderboard_rows(
    session: AsyncSession, *, limit: int
) -> list[tuple[str, int, int, int]]:
    """Return strictly non-PII columns for active opted-in users only."""
    stmt = (
        select(
            User.display_name,
            UserGamificationState.level,
            UserGamificationState.total_xp,
            UserGamificationState.current_streak,
        )
        .join(User, User.id == UserGamificationState.user_id)
        .where(
            UserGamificationState.leaderboard_opt_in.is_(True),
            User.is_active.is_(True),
        )
        .order_by(
            UserGamificationState.total_xp.desc(),
            UserGamificationState.current_streak.desc(),
            User.display_name.asc(),
            UserGamificationState.user_id.asc(),
        )
        .limit(limit)
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], int(row[1]), int(row[2]), int(row[3])) for row in rows]
