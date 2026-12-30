"""Pydantic v2 contracts for student gamification state, achievements, challenges, leaderboard."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

XpSourceType = Literal[
    "topic_complete",
    "practice_correct",
    "assessment_complete",
    "coding_pass",
    "revision_review",
    "challenge_complete",
]

AchievementCriteriaKind = Literal[
    "xp_total",
    "streak_days",
    "topics_completed",
    "practice_correct",
    "challenges_completed",
]

ChallengeKind = Literal["daily", "weekly"]

ChallengeMetricKind = Literal[
    "practice_correct",
    "topics_completed",
    "revision_reviews",
    "coding_passes",
]


class GamificationPreferencesRequest(BaseModel):
    """Privacy preferences update (XP, level, streak, and user_id are strictly server-owned)."""

    model_config = ConfigDict(extra="forbid")

    leaderboard_opt_in: bool


class GamificationProfileResponse(BaseModel):
    """Signed-in student's XP, level progress, streak, and daily cap state."""

    total_xp: int = Field(ge=0)
    level: int = Field(ge=1)
    current_level_xp: int = Field(ge=0)
    next_level_xp: int = Field(ge=1)
    xp_into_level: int = Field(ge=0)
    xp_for_next_level: int = Field(ge=1)
    current_streak: int = Field(ge=0)
    longest_streak: int = Field(ge=0)
    last_activity_date: date | None = None
    leaderboard_opt_in: bool
    today_xp_earned: int = Field(ge=0)
    daily_xp_cap: int = Field(ge=1)


class AchievementItem(BaseModel):
    code: str
    title: str
    description: str
    criteria_kind: AchievementCriteriaKind
    threshold: int = Field(gt=0)
    xp_reward: int = Field(ge=0, le=500)
    unlocked: bool
    unlocked_at: datetime | None = None


class AchievementsListResponse(BaseModel):
    unlocked_count: int = Field(ge=0)
    total_count: int = Field(ge=0)
    items: list[AchievementItem]


class ChallengeItem(BaseModel):
    code: str
    title: str
    description: str
    challenge_kind: ChallengeKind
    metric_kind: ChallengeMetricKind
    period_key: str
    target_count: int = Field(gt=0)
    progress_count: int = Field(ge=0)
    xp_reward: int = Field(ge=1, le=500)
    completed: bool
    completed_at: datetime | None = None


class ChallengesListResponse(BaseModel):
    completed_count: int = Field(ge=0)
    total_count: int = Field(ge=0)
    items: list[ChallengeItem]


class LeaderboardEntry(BaseModel):
    """Privacy-safe public leaderboard row: strictly omits email, user_id, and auth fields."""

    model_config = ConfigDict(extra="forbid")

    rank: int = Field(ge=1)
    display_name: str
    level: int = Field(ge=1)
    total_xp: int = Field(ge=0)
    current_streak: int = Field(ge=0)


class LeaderboardResponse(BaseModel):
    limit: int = Field(ge=1, le=50)
    entries: list[LeaderboardEntry]
