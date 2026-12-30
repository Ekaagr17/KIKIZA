"""Service orchestration for SM-2 spaced revision and the grounded AI tutor."""

import logging
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.config import get_settings
from kikiza_api.modules.curriculum import repository as curriculum_repo
from kikiza_api.modules.curriculum.models import Topic
from kikiza_api.modules.gamification import service as gamification_service
from kikiza_api.modules.revision import ai_service, llm_adapter, repository
from kikiza_api.modules.revision.models import RevisionCard, RevisionCardState
from kikiza_api.modules.revision.schemas import (
    CardDifficulty,
    CardOriginKind,
    CardStatus,
    CreateRevisionCardRequest,
    ReviewCardResponse,
    ReviewHistoryItem,
    ReviewHistoryResponse,
    RevisionCardListResponse,
    RevisionCardResponse,
    RevisionCardStateResponse,
    TutorCitationResponse,
    TutorQuestionRequest,
    TutorQuestionResponse,
)
from kikiza_api.modules.revision.sm2 import SM2_DEFAULT_EASE_FACTOR, compute_sm2

logger = logging.getLogger("kikiza_api.revision")


class RevisionNotFoundError(LookupError):
    """Raised when an approved topic or visible revision card is not found."""


def _map_state(state: RevisionCardState | None) -> RevisionCardStateResponse | None:
    if state is None:
        return None
    return RevisionCardStateResponse(
        repetitions=state.repetitions,
        interval_days=state.interval_days,
        ease_factor=float(state.ease_factor),
        due_at=state.due_at,
        last_reviewed_at=state.last_reviewed_at,
    )


def _map_card(
    card: RevisionCard,
    topic: Topic,
    state: RevisionCardState | None,
) -> RevisionCardResponse:
    return RevisionCardResponse(
        id=card.id,
        topic_id=card.topic_id,
        topic_slug=topic.slug,
        topic_title=topic.title,
        is_personal=card.owner_user_id is not None,
        front_text=card.front_text,
        back_text=card.back_text,
        difficulty=cast(CardDifficulty, card.difficulty),
        origin_kind=cast(CardOriginKind, card.origin_kind),
        status=cast(CardStatus, card.status),
        state=_map_state(state),
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


async def list_cards(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_slug: str | None = None,
) -> RevisionCardListResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        return RevisionCardListResponse(items=[], total=0)

    rows = await repository.list_visible_cards(
        session,
        user_id=user_id,
        curriculum_version_id=version.id,
        topic_slug=topic_slug,
    )
    items = [_map_card(card, topic, state) for card, topic, state in rows]
    return RevisionCardListResponse(items=items, total=len(items))


async def list_due_cards(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_slug: str | None = None,
) -> RevisionCardListResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        return RevisionCardListResponse(items=[], total=0)

    now = datetime.now(UTC)
    rows = await repository.list_due_cards(
        session,
        user_id=user_id,
        curriculum_version_id=version.id,
        now=now,
        topic_slug=topic_slug,
    )
    items = [_map_card(card, topic, state) for card, topic, state in rows]
    return RevisionCardListResponse(items=items, total=len(items))


async def create_personal_card(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    payload: CreateRevisionCardRequest,
) -> RevisionCardResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise RevisionNotFoundError("No approved curriculum version is available")

    found = await curriculum_repo.get_approved_topic_context(
        session, version.id, payload.topic_slug
    )
    if found is None:
        raise RevisionNotFoundError("Topic not found")

    topic, _, _, _ = found
    card = await repository.create_personal_card(
        session,
        owner_user_id=user_id,
        topic_id=topic.id,
        front_text=payload.front_text,
        back_text=payload.back_text,
        difficulty=payload.difficulty,
    )
    await session.commit()
    return _map_card(card, topic, None)


async def review_card(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    card_id: uuid.UUID,
    quality: int,
) -> ReviewCardResponse:
    found = await repository.get_visible_card_by_id(session, user_id=user_id, card_id=card_id)
    if found is None:
        raise RevisionNotFoundError("Revision card not found")

    existing_state = await repository.get_card_state_for_update(
        session, user_id=user_id, card_id=card_id
    )
    now = datetime.now(UTC)

    if existing_state is None:
        previous_interval_days = 0
        result = compute_sm2(
            quality=quality,
            repetitions=0,
            interval_days=1,
            ease_factor=SM2_DEFAULT_EASE_FACTOR,
            now=now,
        )
    else:
        previous_interval_days = existing_state.interval_days
        result = compute_sm2(
            quality=quality,
            repetitions=existing_state.repetitions,
            interval_days=existing_state.interval_days,
            ease_factor=float(existing_state.ease_factor),
            now=now,
        )

    state, review = await repository.upsert_card_state_and_log_review(
        session,
        existing_state=existing_state,
        user_id=user_id,
        card_id=card_id,
        quality=quality,
        previous_interval_days=previous_interval_days,
        repetitions=result.repetitions,
        interval_days=result.interval_days,
        ease_factor=Decimal(f"{result.ease_factor:.2f}"),
        due_at=result.due_at,
        reviewed_at=now,
    )
    await gamification_service.award_xp_event(
        session,
        user_id=user_id,
        source_type="revision_review",
        source_ref_id=str(card_id),
        idempotency_key=f"revision_review:{user_id}:{card_id}:{now.date().isoformat()}",
        base_xp=10,
        today_utc=now.date(),
    )
    await session.commit()
    mapped_state = _map_state(state)
    assert mapped_state is not None
    return ReviewCardResponse(
        card_id=card_id,
        quality=review.quality,
        previous_interval_days=review.previous_interval_days,
        new_interval_days=review.new_interval_days,
        reviewed_at=review.reviewed_at,
        state=mapped_state,
    )


async def list_review_history(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    limit: int = 30,
) -> ReviewHistoryResponse:
    bounded = max(1, min(limit, 100))
    rows = await repository.list_user_review_history(session, user_id=user_id, limit=bounded)
    items = [
        ReviewHistoryItem(
            review_id=review.id,
            card_id=card.id,
            topic_slug=topic.slug,
            topic_title=topic.title,
            front_text=card.front_text,
            quality=review.quality,
            previous_interval_days=review.previous_interval_days,
            new_interval_days=review.new_interval_days,
            reviewed_at=review.reviewed_at,
        )
        for review, card, topic in rows
    ]
    return ReviewHistoryResponse(items=items, total=len(items))


async def ask_grounded_tutor(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    payload: TutorQuestionRequest,
) -> TutorQuestionResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise RevisionNotFoundError("No approved curriculum version is available")

    found = await curriculum_repo.get_approved_topic_context(
        session, version.id, payload.topic_slug
    )
    if found is None:
        raise RevisionNotFoundError("Topic not found")

    topic, _, _, _ = found
    blocks = await curriculum_repo.list_student_visible_content_blocks(session, topic.id)
    context_blocks = [
        ai_service.GroundedContext(
            block_id=str(block.id),
            topic_slug=topic.slug,
            pillar=block.pillar,
            title=block.title,
            body_markdown=block.body_markdown or "",
            content_kind=block.content_kind,
            origin_kind=block.origin_kind,
        )
        for block in blocks
        if block.origin_kind != "ai_draft" and block.status == "published"
    ]

    config = llm_adapter.AiProviderConfig.from_settings(get_settings())
    result = await llm_adapter.generate_grounded_tutor_reply(
        question=payload.question,
        student_code=payload.student_code,
        context_blocks=context_blocks,
        config=config,
    )

    if result.injection_signals:
        # Log only signal categories and IDs — never raw student input or PII.
        logger.warning(
            "Tutor prompt-injection signals detected user_id=%s topic=%s signals=%s",
            user_id,
            topic.slug,
            ",".join(result.injection_signals),
        )

    return TutorQuestionResponse(
        mode=result.mode,
        topic_slug=topic.slug,
        grounded=result.grounded,
        refused=result.refused,
        answer=result.answer,
        guiding_question=result.guiding_question,
        citations=[
            TutorCitationResponse(
                block_id=c.block_id,
                topic_slug=c.topic_slug,
                pillar=c.pillar,
                title=c.title,
                excerpt=c.excerpt,
            )
            for c in result.citations
        ],
        redacted_input_applied=result.redacted_input_applied,
        injection_detected=bool(result.injection_signals),
    )
