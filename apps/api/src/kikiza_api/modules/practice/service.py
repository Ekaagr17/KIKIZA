"""Service layer for answer-hidden listing, stateless demo checks, and graded attempts."""

import uuid
from collections.abc import Sequence
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.modules.curriculum import repository as curriculum_repo
from kikiza_api.modules.gamification import service as gamification_service
from kikiza_api.modules.practice import grading, repository
from kikiza_api.modules.practice.schemas import (
    AttemptHistoryItem,
    AttemptHistoryResponse,
    AttemptSubmitResponse,
    DemoCheckResponse,
    DifficultyLevel,
    MistakeBankResponse,
    MistakeItem,
    PracticeCatalogItem,
    PracticeCatalogResponse,
    PracticeQuestionListResponse,
    PracticeQuestionPublic,
    QuestionType,
)
from kikiza_api.modules.progress import repository as progress_repo


class QuestionNotFoundError(LookupError):
    """Raised when a student-visible question or topic does not exist."""


class OptionOutOfRangeError(ValueError):
    """Raised when selected_option_index falls outside a question's options list."""


def _validate_option_bounds(selected_index: int, options: Sequence[object]) -> None:
    if selected_index < 0 or selected_index >= len(options):
        raise OptionOutOfRangeError(
            f"selected_option_index must be between 0 and {max(len(options) - 1, 0)}"
        )


def _validate_string_options(options: object) -> list[str]:
    if not isinstance(options, list) or not all(
        isinstance(item, str) and len(item) > 0 for item in options
    ):
        raise ValueError("Question options are malformed")
    return options


async def get_topic_questions(
    session: AsyncSession, topic_slug: str
) -> PracticeQuestionListResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise QuestionNotFoundError("No approved curriculum version is available")

    found = await curriculum_repo.get_approved_topic_context(session, version.id, topic_slug)
    if found is None:
        raise QuestionNotFoundError("Topic not found")

    topic, _, _, _ = found
    rows = await repository.list_student_visible_questions_for_topic(session, topic.id)
    items = [
        PracticeQuestionPublic(
            id=q.id,
            topic_id=q.topic_id,
            code=q.code,
            question_type=cast(QuestionType, q.question_type),
            prompt=q.prompt,
            options=_validate_string_options(q.options_json),
            difficulty=cast(DifficultyLevel, q.difficulty),
            sequence_order=q.sequence_order,
            marks=q.marks,
            expects_multi_select=(q.question_type == "multi_select"),
            has_numerical_input=(q.question_type == "numerical" and q.tolerance is not None),
            is_demo=q.is_demo,
        )
        for q in rows
    ]
    return PracticeQuestionListResponse(topic_slug=topic.slug, items=items, total=len(items))


async def check_demo_answer(
    session: AsyncSession,
    *,
    question_id: uuid.UUID,
    selected_option_index: int | None = None,
    selected_option_indices: Sequence[int] | None = None,
    submitted_numerical: float | None = None,
) -> DemoCheckResponse:
    """Statelessly grade a published question for unauthenticated demo mode."""
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise QuestionNotFoundError("No approved curriculum version is available")

    found = await repository.get_student_visible_question_with_topic(
        session, question_id=question_id, curriculum_version_id=version.id
    )
    if found is None:
        raise QuestionNotFoundError("Question not found")

    question, _ = found
    options = _validate_string_options(question.options_json)
    try:
        is_correct, _, _, _ = grading.grade_submission(
            question_type=question.question_type,
            options=options,
            correct_option_index=question.correct_option_index,
            correct_indices=question.correct_indices_json,
            tolerance=question.tolerance,
            selected_option_index=selected_option_index,
            selected_option_indices=selected_option_indices,
            submitted_numerical=submitted_numerical,
        )
    except grading.InvalidSubmissionError as exc:
        raise OptionOutOfRangeError(str(exc)) from exc
    return DemoCheckResponse(
        question_id=question.id,
        is_correct=is_correct,
        explanation=question.explanation,
    )


async def submit_authenticated_attempt(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    question_id: uuid.UUID,
    selected_option_index: int | None = None,
    selected_option_indices: Sequence[int] | None = None,
    submitted_numerical: float | None = None,
) -> AttemptSubmitResponse:
    """Grade server-side, append immutable attempt row, and advance topic to in_progress."""
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise QuestionNotFoundError("No approved curriculum version is available")

    found = await repository.get_student_visible_question_with_topic(
        session, question_id=question_id, curriculum_version_id=version.id
    )
    if found is None:
        raise QuestionNotFoundError("Question not found")

    question, topic = found
    options = _validate_string_options(question.options_json)
    try:
        is_correct, stored_idx, stored_indices, stored_num = grading.grade_submission(
            question_type=question.question_type,
            options=options,
            correct_option_index=question.correct_option_index,
            correct_indices=question.correct_indices_json,
            tolerance=question.tolerance,
            selected_option_index=selected_option_index,
            selected_option_indices=selected_option_indices,
            submitted_numerical=submitted_numerical,
        )
    except grading.InvalidSubmissionError as exc:
        raise OptionOutOfRangeError(str(exc)) from exc
    attempt = await repository.record_attempt(
        session,
        user_id=user_id,
        question_id=question.id,
        selected_option_index=stored_idx,
        selected_indices_json=stored_indices,
        submitted_numerical=stored_num,
        is_correct=is_correct,
    )
    await progress_repo.mark_topic_in_progress_if_unset(session, user_id=user_id, topic_id=topic.id)
    if is_correct:
        await gamification_service.award_xp_event(
            session,
            user_id=user_id,
            source_type="practice_correct",
            source_ref_id=str(question.id),
            idempotency_key=f"practice_correct:{user_id}:{question.id}",
            base_xp=15,
        )
    await session.commit()

    return AttemptSubmitResponse(
        attempt_id=attempt.id,
        question_id=question.id,
        selected_option_index=attempt.selected_option_index,
        selected_option_indices=attempt.selected_indices_json,
        submitted_numerical=(
            float(attempt.submitted_numerical) if attempt.submitted_numerical is not None else None
        ),
        is_correct=attempt.is_correct,
        explanation=question.explanation,
        submitted_at=attempt.submitted_at,
    )


async def get_my_attempts(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_slug: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> AttemptHistoryResponse:
    bounded_limit = max(1, min(limit, 100))
    bounded_offset = max(0, offset)
    rows, total = await repository.list_user_attempts(
        session,
        user_id=user_id,
        topic_slug=topic_slug,
        limit=bounded_limit,
        offset=bounded_offset,
    )
    items = [
        AttemptHistoryItem(
            attempt_id=attempt.id,
            question_id=question.id,
            question_code=question.code,
            question_prompt=question.prompt,
            topic_slug=topic.slug,
            topic_title=topic.title,
            selected_option_index=attempt.selected_option_index,
            selected_option_indices=attempt.selected_indices_json,
            submitted_numerical=(
                float(attempt.submitted_numerical)
                if attempt.submitted_numerical is not None
                else None
            ),
            is_correct=attempt.is_correct,
            submitted_at=attempt.submitted_at,
        )
        for attempt, question, topic in rows
    ]
    return AttemptHistoryResponse(
        items=items,
        total=total,
        limit=bounded_limit,
        offset=bounded_offset,
    )


async def get_practice_catalog(
    session: AsyncSession,
    *,
    difficulty: str | None = None,
    topic_slug: str | None = None,
    subject_slug: str | None = None,
    specialization_slug: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> PracticeCatalogResponse:
    bounded_limit = max(1, min(limit, 100))
    bounded_offset = max(0, offset)
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        return PracticeCatalogResponse(
            items=[], total=0, limit=bounded_limit, offset=bounded_offset
        )
    rows, total = await repository.list_practice_catalog(
        session,
        curriculum_version_id=version.id,
        difficulty=difficulty,
        topic_slug=topic_slug,
        subject_slug=subject_slug,
        specialization_slug=specialization_slug,
        limit=bounded_limit,
        offset=bounded_offset,
    )
    items = [
        PracticeCatalogItem(
            id=q.id,
            topic_id=q.topic_id,
            topic_slug=topic.slug,
            topic_title=topic.title,
            subject_slug=subject.slug,
            subject_title=subject.title,
            semester_number=sem.semester_number,
            code=q.code,
            question_type=cast(QuestionType, q.question_type),
            prompt=q.prompt,
            options=_validate_string_options(q.options_json),
            difficulty=cast(DifficultyLevel, q.difficulty),
            sequence_order=q.sequence_order,
            marks=q.marks,
            expects_multi_select=(q.question_type == "multi_select"),
            has_numerical_input=(q.question_type == "numerical" and q.tolerance is not None),
            is_demo=q.is_demo,
        )
        for q, topic, subject, sem in rows
    ]
    return PracticeCatalogResponse(
        items=items, total=total, limit=bounded_limit, offset=bounded_offset
    )


async def get_my_mistakes(session: AsyncSession, *, user_id: uuid.UUID) -> MistakeBankResponse:
    from datetime import datetime

    rows = await repository.list_user_mistakes(session, user_id=user_id)
    items = [
        MistakeItem(
            question_id=q.id,
            question_code=q.code,
            prompt=q.prompt,
            options=_validate_string_options(q.options_json),
            difficulty=cast(DifficultyLevel, q.difficulty),
            topic_slug=topic.slug,
            topic_title=topic.title,
            subject_slug=subject.slug,
            subject_title=subject.title,
            wrong_attempts_count=wrong_count,
            last_submitted_at=cast(datetime, submitted_at),
        )
        for q, topic, subject, wrong_count, submitted_at in rows
    ]
    return MistakeBankResponse(items=items, total=len(items))
