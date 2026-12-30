"""Service orchestration for registration, login, sessions, and password changes."""

from typing import cast

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.config import Settings
from kikiza_api.modules.auth import repository
from kikiza_api.modules.auth.models import User, UserSession
from kikiza_api.modules.auth.schemas import AuthSessionResponse, UserRole, UserSummary
from kikiza_api.modules.auth.security import (
    PasswordService,
    generate_opaque_token,
    hash_sha256,
)


class EmailAlreadyExistsError(ValueError):
    """Raised when registering an email that already belongs to an account."""


class InvalidCredentialsError(ValueError):
    """Raised when login credentials or current password verification fails."""


class RateLimitExceededError(RuntimeError):
    """Raised when an auth/practice rate limit bucket is exhausted."""

    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__("Too many requests. Please try again later.")
        self.retry_after_seconds = retry_after_seconds


def to_user_summary(user: User) -> UserSummary:
    return UserSummary(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=cast(UserRole, user.role),
        created_at=user.created_at,
    )


async def enforce_rate_limit(
    session: AsyncSession,
    *,
    scope: str,
    identifier: str,
    max_attempts: int,
    window_seconds: int,
) -> None:
    allowed, retry_after = await repository.check_and_increment_rate_limit(
        session,
        scope=scope,
        identifier=identifier,
        max_attempts=max_attempts,
        window_seconds=window_seconds,
    )
    # Persist the rate-limit increment even when returning 429 or raising auth errors.
    await session.commit()
    if not allowed:
        raise RateLimitExceededError(retry_after)


async def register_student(
    session: AsyncSession,
    *,
    email: str,
    display_name: str,
    password: str,
    prior_token: str | None,
    settings: Settings,
    password_service: PasswordService,
) -> tuple[AuthSessionResponse, str]:
    existing = await repository.get_user_by_email(session, email)
    if existing is not None:
        raise EmailAlreadyExistsError("An account with this email already exists")

    pw_hash = await password_service.hash_password(password)
    try:
        user = await repository.create_student_user(
            session,
            email=email,
            display_name=display_name,
            password_hash=pw_hash,
        )
        if prior_token:
            await repository.revoke_session_by_hash(session, hash_sha256(prior_token))
        raw_token = generate_opaque_token()
        csrf_token = generate_opaque_token()
        await repository.create_session_row(
            session,
            user_id=user.id,
            token_hash=hash_sha256(raw_token),
            csrf_token=csrf_token,
            ttl_hours=settings.kikiza_session_ttl_hours,
        )
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise EmailAlreadyExistsError("An account with this email already exists") from exc

    return (
        AuthSessionResponse(user=to_user_summary(user), csrf_token=csrf_token),
        raw_token,
    )


async def login_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    prior_token: str | None,
    settings: Settings,
    password_service: PasswordService,
) -> tuple[AuthSessionResponse, str]:
    user = await repository.get_user_by_email(session, email)
    if user is None or not user.is_active:
        await password_service.verify_dummy(password)
        raise InvalidCredentialsError("Invalid email or password")

    valid = await password_service.verify_password(user.password_hash, password)
    if not valid:
        raise InvalidCredentialsError("Invalid email or password")

    if password_service.needs_rehash(user.password_hash):
        user.password_hash = await password_service.hash_password(password)

    # Always rotate session token on login (mitigates session fixation).
    if prior_token:
        await repository.revoke_session_by_hash(session, hash_sha256(prior_token))

    raw_token = generate_opaque_token()
    csrf_token = generate_opaque_token()
    await repository.create_session_row(
        session,
        user_id=user.id,
        token_hash=hash_sha256(raw_token),
        csrf_token=csrf_token,
        ttl_hours=settings.kikiza_session_ttl_hours,
    )
    await session.commit()

    return (
        AuthSessionResponse(user=to_user_summary(user), csrf_token=csrf_token),
        raw_token,
    )


async def logout_current_session(session: AsyncSession, user_session: UserSession) -> None:
    await repository.revoke_session_by_id(session, user_session.id)
    await session.commit()


async def logout_all_sessions(session: AsyncSession, user: User) -> None:
    await repository.revoke_all_user_sessions(session, user.id)
    await session.commit()


async def update_display_name(
    session: AsyncSession,
    *,
    user: User,
    user_session: UserSession,
    display_name: str,
) -> AuthSessionResponse:
    user.display_name = display_name
    await session.commit()
    return AuthSessionResponse(user=to_user_summary(user), csrf_token=user_session.csrf_token)


async def change_password(
    session: AsyncSession,
    *,
    user: User,
    current_session: UserSession,
    current_password: str,
    new_password: str,
    settings: Settings,
    password_service: PasswordService,
) -> tuple[AuthSessionResponse, str]:
    valid = await password_service.verify_password(user.password_hash, current_password)
    if not valid:
        raise InvalidCredentialsError("Current password is incorrect")

    user.password_hash = await password_service.hash_password(new_password)
    # Revoke every session (including current) and mint a fresh cookie session.
    await repository.revoke_all_user_sessions(session, user.id)
    raw_token = generate_opaque_token()
    csrf_token = generate_opaque_token()
    await repository.create_session_row(
        session,
        user_id=user.id,
        token_hash=hash_sha256(raw_token),
        csrf_token=csrf_token,
        ttl_hours=settings.kikiza_session_ttl_hours,
    )
    await session.commit()
    return (
        AuthSessionResponse(user=to_user_summary(user), csrf_token=csrf_token),
        raw_token,
    )
