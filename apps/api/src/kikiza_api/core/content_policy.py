"""Centralized publication-policy helpers (single source of truth, fail-closed in production)."""

from kikiza_api.core.config import get_settings


def allow_local_authored_preview() -> bool:
    """Return True only when non-production local authored preview is explicitly enabled."""
    cfg = get_settings()
    if cfg.kikiza_env == "production":
        return False
    return bool(cfg.kikiza_allow_local_authored_preview)


def allowed_hierarchy_statuses() -> tuple[str, ...]:
    """Statuses visible for CurriculumVersion, Subject, Unit, and Topic."""
    if allow_local_authored_preview():
        return ("approved", "needs_review")
    return ("approved",)


def allowed_content_statuses() -> tuple[str, ...]:
    """Statuses visible for content blocks, questions, assessments, and shared flashcards."""
    if allow_local_authored_preview():
        return ("published", "draft")
    return ("published",)
