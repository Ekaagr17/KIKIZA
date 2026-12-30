"""FastAPI auth dependencies, cookie management, and CSRF/Origin validation."""

from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import urlsplit

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.config import Settings
from kikiza_api.db.session import get_db_session
from kikiza_api.modules.auth import repository
from kikiza_api.modules.auth.models import User, UserSession
from kikiza_api.modules.auth.security import PasswordService, hash_sha256, verify_csrf_token


@dataclass(slots=True)
class AuthenticatedContext:
    user: User
    session: UserSession

    def __repr__(self) -> str:
        return f"AuthenticatedContext(user_id={self.user.id!r}, session_id={self.session.id!r})"


def get_app_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_request_password_service(request: Request) -> PasswordService:
    svc: PasswordService = request.app.state.password_service
    return svc


def get_client_ip(request: Request) -> str:
    """Use socket peer IP directly (do not blindly trust X-Forwarded-For)."""
    return request.client.host if request.client is not None else "unknown"


def _origin_from_referer(referer: str) -> str | None:
    parsed = urlsplit(referer)
    if parsed.scheme and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}"
    return None


def validate_same_origin(request: Request) -> None:
    """Reject cross-site unsafe requests using Sec-Fetch-Site and Origin/Referer."""
    sec_fetch_site = request.headers.get("Sec-Fetch-Site")
    if sec_fetch_site is not None and sec_fetch_site.lower() == "cross-site":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-site request blocked",
        )

    settings = get_app_settings(request)
    allowed = set(settings.cors_origins_list)
    # Include the request's own Host origin (important when proxied by Next.js or in tests).
    host = request.headers.get("Host")
    if host:
        allowed.add(f"{request.url.scheme}://{host}")

    origin = request.headers.get("Origin")
    if origin is not None:
        if origin not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Request origin is not allowed",
            )
        return

    referer = request.headers.get("Referer")
    if referer is not None:
        ref_origin = _origin_from_referer(referer)
        if ref_origin is None or ref_origin not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Request referer is not allowed",
            )


def set_session_cookie(response: Response, raw_token: str, settings: Settings) -> None:
    """Set HttpOnly SameSite=Lax cookie with Path=/ and strictly NO Domain attribute."""
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        max_age=settings.kikiza_session_ttl_hours * 3600,
        path="/",
        httponly=True,
        secure=settings.kikiza_cookie_secure,
        samesite="lax",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.session_cookie_name,
        path="/",
        httponly=True,
        secure=settings.kikiza_cookie_secure,
        samesite="lax",
    )


async def require_current_user(
    request: Request,
    session: AsyncSession = Depends(get_db_session),  # noqa: B008
) -> AuthenticatedContext:
    settings = get_app_settings(request)
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )

    token_hash = hash_sha256(raw_token)
    now = datetime.now(UTC)
    found = await repository.get_active_session_with_user(
        session,
        token_hash=token_hash,
        idle_hours=settings.kikiza_session_idle_hours,
        now=now,
    )
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session is invalid or expired",
        )

    user_session, user = found
    elapsed = (now - user_session.last_seen_at).total_seconds()
    if elapsed >= settings.kikiza_session_touch_interval_seconds:
        await repository.touch_session(session, user_session.id, now=now)
        await session.commit()

    return AuthenticatedContext(user=user, session=user_session)


async def require_csrf_user(
    request: Request,
    ctx: AuthenticatedContext = Depends(require_current_user),  # noqa: B008
) -> AuthenticatedContext:
    """Protect authenticated unsafe methods with Origin check + session-bound X-CSRF-Token."""
    validate_same_origin(request)
    supplied = request.headers.get("X-CSRF-Token")
    if not verify_csrf_token(ctx.session.csrf_token, supplied):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing CSRF token",
        )
    return ctx
