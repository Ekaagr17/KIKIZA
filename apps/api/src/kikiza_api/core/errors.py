"""Consistent API error envelope and exception handlers."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("kikiza_api.errors")


class ErrorDetail(BaseModel):
    code: str
    message: str
    request_id: str | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail


def _request_id(request: Request) -> str | None:
    value = getattr(request.state, "request_id", None)
    return value if isinstance(value, str) else None


def register_exception_handlers(app: FastAPI) -> None:
    """Install consistent JSON error handlers that never leak internals."""

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed"
        payload = ErrorResponse(
            error=ErrorDetail(
                code=f"http_{exc.status_code}",
                message=detail,
                request_id=_request_id(request),
            )
        )
        return JSONResponse(
            status_code=exc.status_code,
            content=payload.model_dump(),
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, _exc: RequestValidationError
    ) -> JSONResponse:
        payload = ErrorResponse(
            error=ErrorDetail(
                code="validation_error",
                message="Request validation failed",
                request_id=_request_id(request),
            )
        )
        return JSONResponse(status_code=422, content=payload.model_dump())

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        req_id = _request_id(request)
        logger.exception("Unhandled server exception", extra={"request_id": req_id})
        payload = ErrorResponse(
            error=ErrorDetail(
                code="internal_error",
                message="An unexpected internal error occurred",
                request_id=req_id,
            )
        )
        return JSONResponse(status_code=500, content=payload.model_dump())
