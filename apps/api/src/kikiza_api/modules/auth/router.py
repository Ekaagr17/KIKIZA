"""HTTP routes for student registration, opaque cookie sessions, and account settings."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.errors import ErrorResponse
from kikiza_api.db.session import get_db_session
from kikiza_api.modules.auth import service
from kikiza_api.modules.auth.dependencies import (
    AuthenticatedContext,
    clear_session_cookie,
    get_app_settings,
    get_client_ip,
    get_request_password_service,
    require_csrf_user,
    require_current_user,
    set_session_cookie,
    validate_same_origin,
)
from kikiza_api.modules.auth.schemas import (
    AuthSessionResponse,
    ChangePasswordRequest,
    LoginRequest,
    RegisterRequest,
    UpdateProfileRequest,
)
from kikiza_api.modules.auth.security import AuthCapacityError

router = APIRouter(prefix="/auth", tags=["auth"])

DbSession = Annotated[AsyncSession, Depends(get_db_session)]


@router.post(
    "/register",
    response_model=AuthSessionResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        403: {"model": ErrorResponse, "description": "Origin rejected"},
        409: {"model": ErrorResponse, "description": "Email already registered"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
        503: {"model": ErrorResponse, "description": "Auth capacity saturated"},
    },
    summary="Register a new student account",
)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    session: DbSession,
) -> AuthSessionResponse:
    validate_same_origin(request)
    settings = get_app_settings(request)
    pw_service = get_request_password_service(request)

    try:
        await service.enforce_rate_limit(
            session,
            scope="register_ip",
            identifier=get_client_ip(request),
            max_attempts=settings.kikiza_rl_register_ip_max,
            window_seconds=settings.kikiza_rl_register_window_seconds,
        )
        prior_token = request.cookies.get(settings.session_cookie_name)
        auth_resp, raw_token = await service.register_student(
            session,
            email=payload.email,
            display_name=payload.display_name,
            password=payload.password,
            prior_token=prior_token,
            settings=settings,
            password_service=pw_service,
        )
    except service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except service.EmailAlreadyExistsError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except AuthCapacityError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service temporarily busy. Please retry.",
            headers={"Retry-After": "2"},
        ) from exc

    set_session_cookie(response, raw_token, settings)
    return auth_resp


@router.post(
    "/login",
    response_model=AuthSessionResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Invalid credentials"},
        403: {"model": ErrorResponse, "description": "Origin rejected"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
        503: {"model": ErrorResponse, "description": "Auth capacity saturated"},
    },
    summary="Sign in with email and password",
)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    session: DbSession,
) -> AuthSessionResponse:
    validate_same_origin(request)
    settings = get_app_settings(request)
    pw_service = get_request_password_service(request)

    try:
        await service.enforce_rate_limit(
            session,
            scope="login_ip",
            identifier=get_client_ip(request),
            max_attempts=settings.kikiza_rl_login_ip_max,
            window_seconds=settings.kikiza_rl_login_window_seconds,
        )
        await service.enforce_rate_limit(
            session,
            scope="login_email",
            identifier=payload.email,
            max_attempts=settings.kikiza_rl_login_email_max,
            window_seconds=settings.kikiza_rl_login_window_seconds,
        )
        prior_token = request.cookies.get(settings.session_cookie_name)
        auth_resp, raw_token = await service.login_user(
            session,
            email=payload.email,
            password=payload.password,
            prior_token=prior_token,
            settings=settings,
            password_service=pw_service,
        )
    except service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except service.InvalidCredentialsError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except AuthCapacityError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service temporarily busy. Please retry.",
            headers={"Retry-After": "2"},
        ) from exc

    set_session_cookie(response, raw_token, settings)
    return auth_resp


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
    },
    summary="Revoke current session and clear cookie",
)
async def logout(
    request: Request,
    response: Response,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> Response:
    await service.logout_current_session(session, ctx.session)
    settings = get_app_settings(request)
    response.status_code = status.HTTP_204_NO_CONTENT
    clear_session_cookie(response, settings)
    return response


@router.post(
    "/logout-all",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
    },
    summary="Revoke all sessions for the signed-in student",
)
async def logout_all(
    request: Request,
    response: Response,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> Response:
    await service.logout_all_sessions(session, ctx.user)
    settings = get_app_settings(request)
    response.status_code = status.HTTP_204_NO_CONTENT
    clear_session_cookie(response, settings)
    return response


@router.get(
    "/me",
    response_model=AuthSessionResponse,
    responses={401: {"model": ErrorResponse, "description": "Authentication required"}},
    summary="Return the signed-in student profile and session CSRF token",
)
async def get_me(
    ctx: Annotated[AuthenticatedContext, Depends(require_current_user)],
) -> AuthSessionResponse:
    return AuthSessionResponse(
        user=service.to_user_summary(ctx.user),
        csrf_token=ctx.session.csrf_token,
    )


@router.patch(
    "/me",
    response_model=AuthSessionResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication required"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
    },
    summary="Update signed-in student display name",
)
async def patch_me(
    payload: UpdateProfileRequest,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> AuthSessionResponse:
    return await service.update_display_name(
        session,
        user=ctx.user,
        user_session=ctx.session,
        display_name=payload.display_name,
    )


@router.post(
    "/change-password",
    response_model=AuthSessionResponse,
    responses={
        401: {"model": ErrorResponse, "description": "Authentication or current password invalid"},
        403: {"model": ErrorResponse, "description": "CSRF check failed"},
        429: {"model": ErrorResponse, "description": "Rate limit exceeded"},
        503: {"model": ErrorResponse, "description": "Auth capacity saturated"},
    },
    summary="Change password and revoke all existing sessions",
)
async def change_password_route(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    session: DbSession,
    ctx: Annotated[AuthenticatedContext, Depends(require_csrf_user)],
) -> AuthSessionResponse:
    settings = get_app_settings(request)
    pw_service = get_request_password_service(request)

    try:
        await service.enforce_rate_limit(
            session,
            scope="change_pw_user",
            identifier=str(ctx.user.id),
            max_attempts=settings.kikiza_rl_change_pw_user_max,
            window_seconds=settings.kikiza_rl_change_pw_window_seconds,
        )
        auth_resp, raw_token = await service.change_password(
            session,
            user=ctx.user,
            current_session=ctx.session,
            current_password=payload.current_password,
            new_password=payload.new_password,
            settings=settings,
            password_service=pw_service,
        )
    except service.RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except service.InvalidCredentialsError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except AuthCapacityError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service temporarily busy. Please retry.",
            headers={"Retry-After": "2"},
        ) from exc

    set_session_cookie(response, raw_token, settings)
    return auth_resp
