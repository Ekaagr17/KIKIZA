"""Top-level router aggregating API v1 endpoints."""

from fastapi import APIRouter

from kikiza_api.api.v1.health import router as health_router
from kikiza_api.core.errors import ErrorResponse
from kikiza_api.modules.admin.router import router as admin_router
from kikiza_api.modules.assessments.router import router as assessments_router
from kikiza_api.modules.auth.lifecycle_router import router as auth_lifecycle_router
from kikiza_api.modules.auth.router import router as auth_router
from kikiza_api.modules.curriculum.router import router as curriculum_router
from kikiza_api.modules.execution.router import router as execution_router
from kikiza_api.modules.gamification.router import router as gamification_router
from kikiza_api.modules.practice.router import router as practice_router
from kikiza_api.modules.progress.router import router as progress_router
from kikiza_api.modules.revision.router import router as revision_router

api_v1_router = APIRouter(
    prefix="/api/v1",
    responses={
        500: {"model": ErrorResponse, "description": "Unexpected internal error"},
    },
)
api_v1_router.include_router(health_router)
api_v1_router.include_router(curriculum_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(auth_lifecycle_router)
api_v1_router.include_router(execution_router)
api_v1_router.include_router(practice_router)
api_v1_router.include_router(progress_router)
api_v1_router.include_router(gamification_router)
api_v1_router.include_router(assessments_router)
api_v1_router.include_router(revision_router)
api_v1_router.include_router(admin_router)
