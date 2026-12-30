"""Student gamification module (XP ledger, levels, streaks, achievements, challenges)."""

from kikiza_api.modules.gamification.router import router
from kikiza_api.modules.gamification.service import (
    DAILY_XP_CAP,
    MAX_SINGLE_XP_AWARD,
    XpAwardResult,
    award_xp_event,
    compute_level,
    compute_next_streak,
    get_period_key,
)

__all__ = [
    "DAILY_XP_CAP",
    "MAX_SINGLE_XP_AWARD",
    "XpAwardResult",
    "award_xp_event",
    "compute_level",
    "compute_next_streak",
    "get_period_key",
    "router",
]
