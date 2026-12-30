"""Cryptographic helpers for Argon2id password hashing, opaque tokens, and CSRF."""

import asyncio
import hashlib
import hmac
import secrets
from functools import lru_cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from kikiza_api.core.config import Settings, get_settings


class AuthCapacityError(RuntimeError):
    """Raised when concurrent Argon2id operations saturate the configured memory bound."""


def normalize_email(email: str) -> str:
    return email.strip().lower()


def hash_sha256(value: str) -> str:
    """Return lowercase 64-char SHA-256 hex digest (used for session tokens & rate keys)."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def generate_opaque_token() -> str:
    """Return a 256-bit URL-safe random token."""
    return secrets.token_urlsafe(32)


def verify_csrf_token(expected: str, supplied: str | None) -> bool:
    """Constant-time CSRF token comparison."""
    if not supplied:
        return False
    return hmac.compare_digest(expected.encode("utf-8"), supplied.encode("utf-8"))


class PasswordService:
    """Argon2id wrapper running off the event loop with bounded concurrency."""

    def __init__(self, settings: Settings) -> None:
        self._hasher = PasswordHasher(
            memory_cost=settings.kikiza_argon2_memory_kib,
            time_cost=settings.kikiza_argon2_time_cost,
            parallelism=settings.kikiza_argon2_parallelism,
        )
        self._semaphore = asyncio.Semaphore(settings.kikiza_argon2_max_concurrent)
        self._wait_timeout = settings.kikiza_argon2_wait_timeout_seconds
        self._dummy_hash = self._hasher.hash("dummy-timing-guard-password-do-not-use")

    async def _run_bounded(self, fn: object, *args: object) -> object:
        try:
            await asyncio.wait_for(self._semaphore.acquire(), timeout=self._wait_timeout)
        except TimeoutError as exc:
            raise AuthCapacityError("Authentication service temporarily busy") from exc
        try:
            return await asyncio.to_thread(fn, *args)  # type: ignore[arg-type]
        finally:
            self._semaphore.release()

    async def hash_password(self, password: str) -> str:
        result = await self._run_bounded(self._hasher.hash, password)
        assert isinstance(result, str)
        return result

    async def verify_password(self, password_hash: str, password: str) -> bool:
        try:
            result = await self._run_bounded(self._hasher.verify, password_hash, password)
            return bool(result)
        except VerifyMismatchError, VerificationError, InvalidHashError:
            return False

    async def verify_dummy(self, password: str) -> None:
        """Equalize timing when login email does not match any account."""
        await self.verify_password(self._dummy_hash, password)

    def needs_rehash(self, password_hash: str) -> bool:
        return self._hasher.check_needs_rehash(password_hash)


@lru_cache(maxsize=1)
def _default_password_service() -> PasswordService:
    return PasswordService(get_settings())


def get_password_service(settings: Settings | None = None) -> PasswordService:
    if settings is not None:
        return PasswordService(settings)
    return _default_password_service()
