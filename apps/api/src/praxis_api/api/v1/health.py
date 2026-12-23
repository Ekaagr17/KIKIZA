"""Health and readiness endpoints for API v1."""

from typing import Literal

from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel, Field

from praxis_api import __version__
from praxis_api.core.config import Settings, get_settings
from praxis_api.db.session import DatabaseStatus, check_database_connection

router = APIRouter(prefix="/health", tags=["health"])


def _active_settings(request: Request) -> Settings:
    state_settings = getattr(request.app.state, "settings", None)
    return state_settings if isinstance(state_settings, Settings) else get_settings()


class DatabaseHealth(BaseModel):
    status: DatabaseStatus = Field(description="PostgreSQL connectivity state")


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"] = Field(description="Overall service status")
    service: Literal["praxis-api"] = "praxis-api"
    version: str = Field(description="API semantic version")
    environment: str = Field(description="Active runtime environment")
    database: DatabaseHealth


@router.get("", response_model=HealthResponse, summary="Service health check")
async def get_health(request: Request) -> HealthResponse:
    """Return service liveness metadata alongside a non-fatal DB connectivity probe."""
    settings = _active_settings(request)
    db_status = await check_database_connection()
    overall: Literal["ok", "degraded"] = "ok" if db_status == "connected" else "degraded"
    return HealthResponse(
        status=overall,
        version=__version__,
        environment=settings.praxis_env,
        database=DatabaseHealth(status=db_status),
    )


@router.get(
    "/ready",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse, "description": "Database not ready"}},
    summary="Service readiness check",
)
async def get_readiness(request: Request, response: Response) -> HealthResponse:
    """Return 200 only when PostgreSQL responds; 503 otherwise."""
    settings = _active_settings(request)
    db_status = await check_database_connection()
    is_ready = db_status == "connected"
    if not is_ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return HealthResponse(
        status="ok" if is_ready else "degraded",
        version=__version__,
        environment=settings.praxis_env,
        database=DatabaseHealth(status=db_status),
    )
