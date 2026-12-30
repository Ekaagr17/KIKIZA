"""Authenticated HTTP routes for student gamification and privacy-safe leaderboard."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.errors import ErrorResponse
from kikiza_api.db.session import get_db_session
from kikiza_api.modules.auth.dependencies import (
    AuthenticatedContext,
    require_csrf_user,
    require_current_user,
)
from kikiza_api.modules.gamification import service
from kikiza_api.modules.gamification.schemas import (
    AchievementsListResponse,
    ChallengesListResponse,
    GamificationPreferencesRequest,
    GamificationProfileResponse,
    LeaderboardResponse,
)

router = APIRouter(prefix="/gamification", tags=["gamification"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


@router.get(
    "/me",
    response_model=GamificationProfileResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="Get signed-in student's XP, level progress, streak, and opt-in preference",
)
async def get_my_gamification(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> GamificationProfileResponse:
    return await service.get_profile(session, user_id=ctx.user.id)


@router.patch(
    "/me/preferences",
    response_model=GamificationProfileResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
    },
    summary="Update signed-in student's gamification privacy preferences",
)
async def update_my_gamification_preferences(
    payload: GamificationPreferencesRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> GamificationProfileResponse:
    return await service.update_preferences(
        session,
        user_id=ctx.user.id,
        leaderboard_opt_in=payload.leaderboard_opt_in,
    )


@router.get(
    "/achievements",
    response_model=AchievementsListResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List active achievements and unlocked status for the signed-in student",
)
async def get_my_achievements(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> AchievementsListResponse:
    return await service.list_achievements(session, user_id=ctx.user.id)


@router.get(
    "/challenges",
    response_model=ChallengesListResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="List active daily/weekly challenges and current period progress",
)
async def get_my_challenges(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> ChallengesListResponse:
    return await service.list_challenges(session, user_id=ctx.user.id)


@router.get(
    "/leaderboard",
    response_model=LeaderboardResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="Get privacy-safe leaderboard of opted-in students only",
)
async def get_leaderboard(
    session: DbSession,
    _ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
    limit: Annotated[int, Query(ge=1, le=service.MAX_LEADERBOARD_LIMIT)] = 20,
) -> LeaderboardResponse:
    return await service.get_leaderboard(session, limit=limit)
