"""PostgreSQL repository layer for SM-2 revision cards, states, and review logs.

Every query strictly scopes private cards and SM-2 state by authenticated ``user_id``.
Shared curriculum cards are exposed only when ``owner_user_id IS NULL AND status = 'published'``
and attached to an approved topic/unit/subject chain.
"""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import ColumnElement, and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.content_policy import (
    allowed_content_statuses,
    allowed_hierarchy_statuses,
)
from kikiza_api.modules.curriculum.models import Semester, Subject, Topic, Unit
from kikiza_api.modules.revision.models import (
    RevisionCard,
    RevisionCardState,
    RevisionReview,
)


def _visibility_predicate(user_id: uuid.UUID) -> ColumnElement[bool]:
    return or_(
        and_(
            RevisionCard.owner_user_id.is_(None),
            RevisionCard.status.in_(allowed_content_statuses()),
        ),
        RevisionCard.owner_user_id == user_id,
    )


async def list_visible_cards(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    curriculum_version_id: uuid.UUID,
    topic_slug: str | None = None,
) -> list[tuple[RevisionCard, Topic, RevisionCardState | None]]:
    """Return shared published curriculum cards + caller's own cards (never peers' cards)."""
    stmt = (
        select(RevisionCard, Topic, RevisionCardState)
        .join(Topic, Topic.id == RevisionCard.topic_id)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .outerjoin(
            RevisionCardState,
            and_(
                RevisionCardState.card_id == RevisionCard.id,
                RevisionCardState.user_id == user_id,
            ),
        )
        .where(
            Semester.curriculum_version_id == curriculum_version_id,
            Topic.status.in_(allowed_hierarchy_statuses()),
            Unit.status.in_(allowed_hierarchy_statuses()),
            Subject.status.in_(allowed_hierarchy_statuses()),
            _visibility_predicate(user_id),
        )
        .order_by(RevisionCard.created_at.asc(), RevisionCard.id.asc())
    )
    if topic_slug is not None:
        stmt = stmt.where(Topic.slug == topic_slug)

    rows = (await session.execute(stmt)).all()
    return [(row[0], row[1], row[2]) for row in rows]


async def list_due_cards(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    curriculum_version_id: uuid.UUID,
    now: datetime,
    topic_slug: str | None = None,
) -> list[tuple[RevisionCard, Topic, RevisionCardState | None]]:
    """Return visible cards that are unreviewed or whose ``due_at <= now``."""
    stmt = (
        select(RevisionCard, Topic, RevisionCardState)
        .join(Topic, Topic.id == RevisionCard.topic_id)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .outerjoin(
            RevisionCardState,
            and_(
                RevisionCardState.card_id == RevisionCard.id,
                RevisionCardState.user_id == user_id,
            ),
        )
        .where(
            Semester.curriculum_version_id == curriculum_version_id,
            Topic.status.in_(allowed_hierarchy_statuses()),
            Unit.status.in_(allowed_hierarchy_statuses()),
            Subject.status.in_(allowed_hierarchy_statuses()),
            _visibility_predicate(user_id),
            or_(RevisionCardState.id.is_(None), RevisionCardState.due_at <= now),
        )
        .order_by(
            RevisionCardState.due_at.asc().nulls_last(),
            RevisionCard.created_at.asc(),
        )
    )
    if topic_slug is not None:
        stmt = stmt.where(Topic.slug == topic_slug)

    rows = (await session.execute(stmt)).all()
    return [(row[0], row[1], row[2]) for row in rows]


async def get_visible_card_by_id(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    card_id: uuid.UUID,
) -> tuple[RevisionCard, Topic] | None:
    """Resolve a single card strictly if visible to ``user_id`` on an approved topic."""
    stmt = (
        select(RevisionCard, Topic)
        .join(Topic, Topic.id == RevisionCard.topic_id)
        .join(Unit, Unit.id == Topic.unit_id)
        .join(Subject, Subject.id == Unit.subject_id)
        .join(Semester, Semester.id == Subject.semester_id)
        .where(
            RevisionCard.id == card_id,
            Topic.status.in_(allowed_hierarchy_statuses()),
            Unit.status.in_(allowed_hierarchy_statuses()),
            Subject.status.in_(allowed_hierarchy_statuses()),
            _visibility_predicate(user_id),
        )
        .limit(1)
    )
    row = (await session.execute(stmt)).first()
    return (row[0], row[1]) if row is not None else None


async def create_personal_card(
    session: AsyncSession,
    *,
    owner_user_id: uuid.UUID,
    topic_id: uuid.UUID,
    front_text: str,
    back_text: str,
    difficulty: str,
) -> RevisionCard:
    card = RevisionCard(
        topic_id=topic_id,
        owner_user_id=owner_user_id,
        front_text=front_text,
        back_text=back_text,
        difficulty=difficulty,
        origin_kind="student",
        status="published",
    )
    session.add(card)
    await session.flush()
    return card


async def get_card_state_for_update(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    card_id: uuid.UUID,
) -> RevisionCardState | None:
    stmt = (
        select(RevisionCardState)
        .where(
            RevisionCardState.user_id == user_id,
            RevisionCardState.card_id == card_id,
        )
        .with_for_update()
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def upsert_card_state_and_log_review(
    session: AsyncSession,
    *,
    existing_state: RevisionCardState | None,
    user_id: uuid.UUID,
    card_id: uuid.UUID,
    quality: int,
    previous_interval_days: int,
    repetitions: int,
    interval_days: int,
    ease_factor: Decimal,
    due_at: datetime,
    reviewed_at: datetime,
) -> tuple[RevisionCardState, RevisionReview]:
    if existing_state is None:
        state = RevisionCardState(
            user_id=user_id,
            card_id=card_id,
            repetitions=repetitions,
            interval_days=interval_days,
            ease_factor=ease_factor,
            due_at=due_at,
            last_reviewed_at=reviewed_at,
        )
        session.add(state)
    else:
        existing_state.repetitions = repetitions
        existing_state.interval_days = interval_days
        existing_state.ease_factor = ease_factor
        existing_state.due_at = due_at
        existing_state.last_reviewed_at = reviewed_at
        state = existing_state

    review = RevisionReview(
        user_id=user_id,
        card_id=card_id,
        quality=quality,
        previous_interval_days=previous_interval_days,
        new_interval_days=interval_days,
        reviewed_at=reviewed_at,
    )
    session.add(review)
    await session.flush()
    return state, review


async def list_user_review_history(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    limit: int = 30,
) -> list[tuple[RevisionReview, RevisionCard, Topic]]:
    """Return immutable SM-2 review history strictly scoped to ``user_id``."""
    stmt = (
        select(RevisionReview, RevisionCard, Topic)
        .join(RevisionCard, RevisionCard.id == RevisionReview.card_id)
        .join(Topic, Topic.id == RevisionCard.topic_id)
        .where(
            RevisionReview.user_id == user_id,
            _visibility_predicate(user_id),
        )
        .order_by(RevisionReview.reviewed_at.desc(), RevisionReview.id.desc())
        .limit(limit)
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], row[1], row[2]) for row in rows]
