"""Top-level router aggregating API v1 endpoints."""

from fastapi import APIRouter

from praxis_api.api.v1.health import router as health_router
from praxis_api.core.errors import ErrorResponse
from praxis_api.modules.curriculum.router import router as curriculum_router

api_v1_router = APIRouter(
    prefix="/api/v1",
    responses={
        500: {"model": ErrorResponse, "description": "Unexpected internal error"},
    },
)
api_v1_router.include_router(health_router)
api_v1_router.include_router(curriculum_router)
