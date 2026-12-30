"""FastAPI application factory for the KIKIZA modular monolith."""

import logging
import re
import uuid
from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from kikiza_api import __version__
from kikiza_api.api.v1.router import api_v1_router
from kikiza_api.core.config import Settings, get_settings
from kikiza_api.core.errors import register_exception_handlers
from kikiza_api.core.logging import configure_logging
from kikiza_api.db.session import dispose_engine, get_session_factory, init_engine
from kikiza_api.modules.auth.security import PasswordService
from kikiza_api.modules.execution.events import ExecutionEventBroker
from kikiza_api.modules.execution.internal_router import internal_router as worker_internal_router

logger = logging.getLogger("kikiza_api")

_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,128}$")


def resolve_request_id(incoming: str | None) -> str:
    """Return a validated ASCII request ID or generate a fresh UUIDv4."""
    if incoming is not None and _REQUEST_ID_PATTERN.fullmatch(incoming):
        return incoming
    return str(uuid.uuid4())


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI app instance."""
    cfg = settings or get_settings()
    configure_logging(cfg.kikiza_log_level)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
        logger.info("Starting KIKIZA API v%s (env=%s)", __version__, cfg.kikiza_env)
        init_engine(cfg)
        _app.state.session_factory = get_session_factory()
        if cfg.kikiza_execution_enabled:
            broker.start()
        try:
            yield
        finally:
            await broker.stop()
            await dispose_engine()
            logger.info("KIKIZA API stopped")

    app = FastAPI(
        title="KIKIZA API",
        version=__version__,
        description=(
            "Modular monolith backend API for KIKIZA. "
            "Includes curriculum foundation, cookie-session auth, server-graded practice, "
            "and student-owned progress."
        ),
        openapi_url="/openapi.json",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )
    broker = ExecutionEventBroker(cfg.database_url)
    app.state.settings = cfg
    app.state.password_service = PasswordService(cfg)
    app.state.execution_broker = broker
    app.state.session_factory = get_session_factory()

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Request-ID", "X-CSRF-Token"],
    )

    @app.middleware("http")
    async def add_request_id_and_security_headers(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        request_id = resolve_request_id(request.headers.get("X-Request-ID"))
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if cfg.kikiza_env == "production":
            response.headers["Strict-Transport-Security"] = (
                "max-age=63072000; includeSubDomains; preload"
            )
        path = request.url.path
        if "cache-control" not in response.headers:
            if path.startswith(
                (
                    "/api/v1/auth/",
                    "/api/v1/admin/",
                    "/api/v1/me/",
                    "/api/v1/execution/",
                    "/api/v1/practice/",
                    "/api/v1/questions/",
                    "/api/v1/assessments/",
                    "/api/v1/revision/",
                    "/api/v1/ai/",
                    "/internal/v1/worker/",
                )
            ):
                response.headers["Cache-Control"] = "no-store"
            elif (
                request.method == "GET"
                and response.status_code == 200
                and (
                    path in ("/api/v1/semesters", "/api/v1/curriculum/specializations")
                    or path.startswith(("/api/v1/semesters/", "/api/v1/subjects/"))
                    or (path.startswith("/api/v1/topics/") and not path.endswith("/questions"))
                )
            ):
                response.headers["Cache-Control"] = (
                    "public, s-maxage=300, stale-while-revalidate=600"
                )
        return response

    register_exception_handlers(app)
    app.include_router(api_v1_router)
    app.include_router(worker_internal_router)
    return app


app = create_app()
