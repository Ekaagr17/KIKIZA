"""Service orchestration for published assessments, timed sessions, and server-side grading."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal, cast

from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.modules.assessments import grader, repository
from kikiza_api.modules.assessments.models import AssessmentQuestion, AssessmentResponse
from kikiza_api.modules.assessments.schemas import (
    AssessmentDetailResponse,
    AssessmentKind,
    AssessmentListResponse,
    AssessmentQuestionPublic,
    AssessmentQuestionResult,
    AssessmentSessionDetailResponse,
    AssessmentSessionListResponse,
    AssessmentSessionStartResponse,
    AssessmentSessionSummary,
    AssessmentSubmitRequest,
    AssessmentSubmitResponse,
    AssessmentSummary,
    SessionStatus,
)
from kikiza_api.modules.gamification import service as gamification_service
from kikiza_api.modules.practice.models import PracticeQuestion

EXPIRY_GRACE_SECONDS = 10


class AssessmentNotFoundError(LookupError):
    """Raised when a published assessment does not exist."""


class AssessmentSessionNotFoundError(LookupError):
    """Raised when a session does not exist or belongs to another student."""


class AssessmentSessionConflictError(RuntimeError):
    """Raised when attempting to submit an already submitted or expired session."""


class InvalidAssessmentAnswerError(ValueError):
    """Raised when a submitted answer references an unknown question or invalid option."""


def _validate_string_options(options: object) -> list[str]:
    if not isinstance(options, list) or not all(
        isinstance(item, str) and len(item) > 0 for item in options
    ):
        raise ValueError("Question options are malformed")
    return options


def _to_public_question(
    link: AssessmentQuestion, question: PracticeQuestion
) -> AssessmentQuestionPublic:
    return AssessmentQuestionPublic(
        question_id=question.id,
        question_type=question.question_type,
        prompt=question.prompt,
        options=_validate_string_options(question.options_json),
        points=link.points,
        sequence_order=link.sequence_order,
        difficulty=question.difficulty,
    )


async def list_published_assessments(session: AsyncSession) -> AssessmentListResponse:
    rows = await repository.list_published_assessments(session)
    items = [
        AssessmentSummary(
            id=assessment.id,
            slug=assessment.slug,
            title=assessment.title,
            description=assessment.description,
            subject_id=assessment.subject_id,
            topic_id=assessment.topic_id,
            assessment_kind=cast(AssessmentKind, assessment.assessment_kind),
            time_limit_minutes=assessment.time_limit_minutes,
            passing_score_pct=assessment.passing_score_pct,
            question_count=question_count,
            total_points=total_points,
            is_demo=assessment.is_demo,
        )
        for assessment, question_count, total_points in rows
    ]
    return AssessmentListResponse(items=items, total=len(items))


async def get_published_assessment(
    session: AsyncSession,
    *,
    slug: str,
) -> AssessmentDetailResponse:
    assessment = await repository.get_published_assessment_by_slug(session, slug=slug)
    if assessment is None:
        raise AssessmentNotFoundError("Assessment not found")

    question_rows = await repository.list_assessment_questions(session, assessment_id=assessment.id)
    public_questions = [_to_public_question(link, q) for link, q in question_rows]
    total_points = sum(q.points for q in public_questions)

    return AssessmentDetailResponse(
        id=assessment.id,
        slug=assessment.slug,
        title=assessment.title,
        description=assessment.description,
        subject_id=assessment.subject_id,
        topic_id=assessment.topic_id,
        assessment_kind=cast(AssessmentKind, assessment.assessment_kind),
        time_limit_minutes=assessment.time_limit_minutes,
        passing_score_pct=assessment.passing_score_pct,
        total_points=total_points,
        is_demo=assessment.is_demo,
        questions=public_questions,
    )


async def start_assessment_session(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    slug: str,
) -> AssessmentSessionStartResponse:
    assessment = await repository.get_published_assessment_by_slug(session, slug=slug)
    if assessment is None:
        raise AssessmentNotFoundError("Assessment not found")

    question_rows = await repository.list_assessment_questions(session, assessment_id=assessment.id)
    public_questions = [_to_public_question(link, q) for link, q in question_rows]
    total_points = sum(q.points for q in public_questions)

    started_at = datetime.now(UTC)
    expires_at = started_at + timedelta(minutes=assessment.time_limit_minutes)

    row = await repository.create_assessment_session(
        session,
        user_id=user_id,
        assessment_id=assessment.id,
        started_at=started_at,
        expires_at=expires_at,
        total_points=total_points,
    )
    await session.commit()

    return AssessmentSessionStartResponse(
        session_id=row.id,
        assessment_id=assessment.id,
        assessment_slug=assessment.slug,
        assessment_title=assessment.title,
        status=cast(SessionStatus, row.status),
        started_at=row.started_at,
        expires_at=row.expires_at,
        total_points=row.total_points,
        passing_score_pct=assessment.passing_score_pct,
        questions=public_questions,
    )


async def list_my_sessions(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> AssessmentSessionListResponse:
    rows = await repository.list_user_sessions(session, user_id=user_id)
    items = [
        AssessmentSessionSummary(
            session_id=s.id,
            assessment_id=assessment.id,
            assessment_slug=assessment.slug,
            assessment_title=assessment.title,
            assessment_kind=cast(AssessmentKind, assessment.assessment_kind),
            status=cast(SessionStatus, s.status),
            started_at=s.started_at,
            expires_at=s.expires_at,
            submitted_at=s.submitted_at,
            earned_points=s.earned_points,
            total_points=s.total_points,
            score_pct=s.score_pct,
            passed=s.passed,
        )
        for s, assessment in rows
    ]
    return AssessmentSessionListResponse(items=items, total=len(items))


async def get_my_session(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
) -> AssessmentSessionDetailResponse:
    found = await repository.get_user_session_with_assessment(
        session,
        session_id=session_id,
        user_id=user_id,
    )
    if found is None:
        raise AssessmentSessionNotFoundError("Assessment session not found")

    s, assessment = found
    question_rows = await repository.list_assessment_questions(session, assessment_id=assessment.id)

    if s.status == "in_progress":
        public_questions = [_to_public_question(link, q) for link, q in question_rows]
        return AssessmentSessionDetailResponse(
            session_id=s.id,
            assessment_id=assessment.id,
            assessment_slug=assessment.slug,
            assessment_title=assessment.title,
            assessment_kind=cast(AssessmentKind, assessment.assessment_kind),
            status="in_progress",
            started_at=s.started_at,
            expires_at=s.expires_at,
            submitted_at=None,
            earned_points=s.earned_points,
            total_points=s.total_points,
            score_pct=s.score_pct,
            passing_score_pct=assessment.passing_score_pct,
            passed=s.passed,
            questions=public_questions,
            results=None,
        )

    responses = await repository.list_session_responses(session, session_id=s.id)
    responses_by_qid = {r.question_id: r for r in responses}
    results = [
        AssessmentQuestionResult(
            question_id=q.id,
            prompt=q.prompt,
            options=_validate_string_options(q.options_json),
            selected_option_index=(
                responses_by_qid[q.id].selected_option_index if q.id in responses_by_qid else None
            ),
            is_correct=(responses_by_qid[q.id].is_correct if q.id in responses_by_qid else False),
            points_possible=link.points,
            points_earned=(responses_by_qid[q.id].points_earned if q.id in responses_by_qid else 0),
            explanation=q.explanation,
            answered_at=(responses_by_qid[q.id].answered_at if q.id in responses_by_qid else None),
        )
        for link, q in question_rows
    ]
    return AssessmentSessionDetailResponse(
        session_id=s.id,
        assessment_id=assessment.id,
        assessment_slug=assessment.slug,
        assessment_title=assessment.title,
        assessment_kind=cast(AssessmentKind, assessment.assessment_kind),
        status=cast(SessionStatus, s.status),
        started_at=s.started_at,
        expires_at=s.expires_at,
        submitted_at=s.submitted_at,
        earned_points=s.earned_points,
        total_points=s.total_points,
        score_pct=s.score_pct,
        passing_score_pct=assessment.passing_score_pct,
        passed=s.passed,
        questions=None,
        results=results,
    )


async def submit_assessment_session(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
    payload: AssessmentSubmitRequest,
) -> AssessmentSubmitResponse:
    """Atomically grade a timed session server-side and prevent double submission."""
    found = await repository.get_user_session_with_assessment(
        session,
        session_id=session_id,
        user_id=user_id,
        for_update=True,
    )
    if found is None:
        raise AssessmentSessionNotFoundError("Assessment session not found")

    s, assessment = found
    if s.status != "in_progress":
        raise AssessmentSessionConflictError("Assessment session has already been submitted")

    question_rows = await repository.list_assessment_questions(session, assessment_id=assessment.id)
    questions_by_id = {q.id: (link, q) for link, q in question_rows}

    submitted_by_qid: dict[uuid.UUID, int] = {}
    for ans in payload.answers:
        item = questions_by_id.get(ans.question_id)
        if item is None:
            raise InvalidAssessmentAnswerError(
                "Answer references a question not in this assessment"
            )
        _, question = item
        options = _validate_string_options(question.options_json)
        if ans.selected_option_index < 0 or ans.selected_option_index >= len(options):
            raise InvalidAssessmentAnswerError(
                f"selected_option_index must be between 0 and {max(len(options) - 1, 0)}"
            )
        submitted_by_qid[ans.question_id] = ans.selected_option_index

    now = datetime.now(UTC)
    deadline = s.expires_at + timedelta(seconds=EXPIRY_GRACE_SECONDS)
    final_status: Literal["submitted", "expired"] = "expired" if now > deadline else "submitted"

    response_rows: list[AssessmentResponse] = []
    results: list[AssessmentQuestionResult] = []
    earned_points = 0
    total_points = 0

    for link, q in question_rows:
        total_points += link.points
        selected_idx = submitted_by_qid.get(q.id)
        if selected_idx is not None:
            is_correct = grader.score_assessment_mcq(q.correct_option_index, selected_idx)
            pts = link.points if is_correct else 0
            earned_points += pts
            response_rows.append(
                AssessmentResponse(
                    session_id=s.id,
                    question_id=q.id,
                    selected_option_index=selected_idx,
                    is_correct=is_correct,
                    points_earned=pts,
                    answered_at=now,
                )
            )
            answered_at: datetime | None = now
        else:
            is_correct = False
            pts = 0
            answered_at = None

        results.append(
            AssessmentQuestionResult(
                question_id=q.id,
                prompt=q.prompt,
                options=_validate_string_options(q.options_json),
                selected_option_index=selected_idx,
                is_correct=is_correct,
                points_possible=link.points,
                points_earned=pts,
                explanation=q.explanation,
                answered_at=answered_at,
            )
        )

    score_pct, passed = grader.compute_score_summary(
        earned_points=earned_points,
        total_points=total_points,
        passing_score_pct=assessment.passing_score_pct,
    )

    s.status = final_status
    s.submitted_at = now
    s.earned_points = earned_points
    s.total_points = total_points
    s.score_pct = score_pct
    s.passed = passed

    await repository.insert_session_responses(session, response_rows)
    await gamification_service.award_xp_event(
        session,
        user_id=user_id,
        source_type="assessment_complete",
        source_ref_id=str(s.id),
        idempotency_key=f"assessment_complete:{user_id}:{s.id}",
        base_xp=50 if passed else 20,
        today_utc=now.date(),
    )
    await session.commit()

    return AssessmentSubmitResponse(
        session_id=s.id,
        assessment_slug=assessment.slug,
        status=final_status,
        submitted_at=now,
        earned_points=earned_points,
        total_points=total_points,
        score_pct=score_pct,
        passing_score_pct=assessment.passing_score_pct,
        passed=passed,
        results=results,
    )
