"""HTTP routes for email verification, password reset, data export, and account deletion."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.core.errors import ErrorResponse
from praxis_api.db.session import get_db_session
from praxis_api.modules.auth import lifecycle, service
from praxis_api.modules.auth.dependencies import (
    AuthenticatedContext,
    clear_session_cookie,
    get_app_settings,
    get_client_ip,
    get_request_password_service,
    require_csrf_user,
    require_current_user,
    validate_same_origin,
)
from praxis_api.modules.auth.security import AuthCapacityError

router = APIRouter(prefix="/auth", tags=["auth-lifecycle"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]

# Rate limits for auth lifecycle actions (PostgreSQL-backed, hashed keys).
_RL_VERIFY_REQ_USER_MAX = 5
_RL_VERIFY_REQ_WINDOW_SECONDS = 3600
_RL_VERIFY_CONFIRM_IP_MAX = 20
_RL_VERIFY_CONFIRM_WINDOW_SECONDS = 900
_RL_RESET_REQ_IP_MAX = 10
_RL_RESET_REQ_EMAIL_MAX = 5
_RL_RESET_REQ_WINDOW_SECONDS = 900
_RL_RESET_CONFIRM_IP_MAX = 20
_RL_RESET_CONFIRM_WINDOW_SECONDS = 900
_RL_DELETE_USER_MAX = 5
_RL_DELETE_WINDOW_SECONDS = 900


class LifecycleMessageResponse(BaseModel):
    message: str
    dev_token: str | None = None


class VerifyEmailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=16, max_length=256)

    @field_validator("token")
    @classmethod
    def check_token(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Verification token is required")
        return trimmed


class RequestPasswordResetRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(min_length=3, max_length=254)

    @field_validator("email")
    @classmethod
    def normalize(cls, value: str) -> str:
        return value.strip().lower()


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=12, max_length=128)

    @field_validator("token")
    @classmethod
    def check_token(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Reset token is required")
        return trimmed


class DeleteAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirm_password: str = Field(min_length=1, max_length=128)


class PersonalDataExportResponse(BaseModel):
    exported_at: str
    profile: dict[str, Any]
    topic_progress: list[dict[str, Any]]
    question_attempts: list[dict[str, Any]]
    assessment_sessions: list[dict[str, Any]]
    gamification_state: dict[str, Any] | None
    xp_events: list[dict[str, Any]]
    revision_cards_owned: list[dict[str, Any]]
    revision_reviews: list[dict[str, Any]]
    code_submissions: list[dict[str, Any]]


@router.post(
    "/request-verification",
    response_model=LifecycleMessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
    summary="Issue a single-use email verification token for the signed-in account",
)
async def request_verification(
    request: Request,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> LifecycleMessageResponse:
    settings = get_app_settings(request)
    try:
        await service.enforce_rate_limit(
            session,
            scope="verify_req_user",
            identifier=str(ctx.user.id),
            max_attempts=_RL_VERIFY_REQ_USER_MAX,
            window_seconds=_RL_VERIFY_REQ_WINDOW_SECONDS,
        )
    except service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc

    raw_token = await lifecycle.issue_email_verification_token(session, user_id=ctx.user.id)
    return LifecycleMessageResponse(
        message="Verification instruction has been prepared.",
        dev_token=lifecycle.expose_dev_token(raw_token, settings),
    )


@router.post(
    "/verify-email",
    response_model=LifecycleMessageResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid or expired verification token"},
        403: {"model": ErrorResponse, "description": "Origin rejected"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
    summary="Verify account email using a single-use verification token",
)
async def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    session: DbSession,
) -> LifecycleMessageResponse:
    validate_same_origin(request)
    try:
        await service.enforce_rate_limit(
            session,
            scope="verify_confirm_ip",
            identifier=get_client_ip(request),
            max_attempts=_RL_VERIFY_CONFIRM_IP_MAX,
            window_seconds=_RL_VERIFY_CONFIRM_WINDOW_SECONDS,
        )
        await lifecycle.consume_email_verification_token(session, raw_token=payload.token)
    except service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except lifecycle.InvalidOrExpiredTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return LifecycleMessageResponse(message="Email address verified.")


@router.post(
    "/request-password-reset",
    response_model=LifecycleMessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
    responses={
        403: {"model": ErrorResponse, "description": "Origin rejected"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
    },
    summary="Request a password reset instruction (anti-enumeration safe)",
)
async def request_password_reset(
    payload: RequestPasswordResetRequest,
    request: Request,
    session: DbSession,
) -> LifecycleMessageResponse:
    validate_same_origin(request)
    settings = get_app_settings(request)

    try:
        await service.enforce_rate_limit(
            session,
            scope="pw_reset_ip",
            identifier=get_client_ip(request),
            max_attempts=_RL_RESET_REQ_IP_MAX,
            window_seconds=_RL_RESET_REQ_WINDOW_SECONDS,
        )
        await service.enforce_rate_limit(
            session,
            scope="pw_reset_email",
            identifier=payload.email,
            max_attempts=_RL_RESET_REQ_EMAIL_MAX,
            window_seconds=_RL_RESET_REQ_WINDOW_SECONDS,
        )
    except service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc

    raw_token = await lifecycle.issue_password_reset_token(session, email=payload.email)
    return LifecycleMessageResponse(
        message=lifecycle.NEUTRAL_PASSWORD_RESET_MESSAGE,
        dev_token=lifecycle.expose_dev_token(raw_token, settings),
    )


@router.post(
    "/reset-password",
    response_model=LifecycleMessageResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid or expired reset token"},
        403: {"model": ErrorResponse, "description": "Origin rejected"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
        503: {"model": ErrorResponse, "description": "Auth capacity saturated"},
    },
    summary="Reset password with a single-use token and revoke all active sessions",
)
async def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    session: DbSession,
) -> LifecycleMessageResponse:
    validate_same_origin(request)
    pw_service = get_request_password_service(request)

    try:
        await service.enforce_rate_limit(
            session,
            scope="pw_reset_confirm_ip",
            identifier=get_client_ip(request),
            max_attempts=_RL_RESET_CONFIRM_IP_MAX,
            window_seconds=_RL_RESET_CONFIRM_WINDOW_SECONDS,
        )
        await lifecycle.consume_password_reset_token(
            session,
            raw_token=payload.token,
            new_password=payload.new_password,
            password_service=pw_service,
        )
    except service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except lifecycle.InvalidOrExpiredTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    except AuthCapacityError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service temporarily busy. Please retry.",
            headers={"Retry-After": "2"},
        ) from exc

    return LifecycleMessageResponse(message="Password has been reset. Please sign in again.")


@router.get(
    "/me/export",
    response_model=PersonalDataExportResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="Export the signed-in user's personal data snapshot",
)
async def export_my_data(
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> PersonalDataExportResponse:
    snapshot = await lifecycle.export_user_personal_data(session, user_id=ctx.user.id)
    return PersonalDataExportResponse(**snapshot)


@router.delete(
    "/me",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF or password confirmation failed"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
        503: {"model": ErrorResponse, "description": "Auth capacity saturated"},
    },
    summary="Permanently delete the signed-in account after password confirmation",
)
async def delete_my_account(
    payload: DeleteAccountRequest,
    request: Request,
    response: Response,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> Response:
    settings = get_app_settings(request)
    pw_service = get_request_password_service(request)

    try:
        await service.enforce_rate_limit(
            session,
            scope="delete_account_user",
            identifier=str(ctx.user.id),
            max_attempts=_RL_DELETE_USER_MAX,
            window_seconds=_RL_DELETE_WINDOW_SECONDS,
        )
        await lifecycle.delete_user_account(
            session,
            user=ctx.user,
            confirm_password=payload.confirm_password,
            password_service=pw_service,
        )
    except service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except lifecycle.PasswordConfirmationError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    except AuthCapacityError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service temporarily busy. Please retry.",
            headers={"Retry-After": "2"},
        ) from exc

    response.status_code = status.HTTP_204_NO_CONTENT
    clear_session_cookie(response, settings)
    return response
