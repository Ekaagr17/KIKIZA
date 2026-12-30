"""PostgreSQL repository layer for published assessments and user-scoped sessions."""

import uuid
from datetime import datetime

from sqlalchemy import and_, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from kikiza_api.core.content_policy import allowed_content_statuses
from kikiza_api.modules.assessments.models import (
    Assessment,
    AssessmentQuestion,
    AssessmentResponse,
    AssessmentSession,
)
from kikiza_api.modules.practice.models import PracticeQuestion


async def list_published_assessments(
    session: AsyncSession,
) -> list[tuple[Assessment, int, int]]:
    """Return published assessments with student-visible question counts and total points."""
    stmt = (
        select(
            Assessment,
            func.count(PracticeQuestion.id),
            func.coalesce(
                func.sum(
                    case((PracticeQuestion.id.is_not(None), AssessmentQuestion.points), else_=0)
                ),
                0,
            ),
        )
        .outerjoin(AssessmentQuestion, AssessmentQuestion.assessment_id == Assessment.id)
        .outerjoin(
            PracticeQuestion,
            and_(
                PracticeQuestion.id == AssessmentQuestion.question_id,
                PracticeQuestion.status.in_(allowed_content_statuses()),
                PracticeQuestion.origin_kind != "ai_draft",
            ),
        )
        .where(Assessment.status.in_(allowed_content_statuses()))
        .group_by(Assessment.id)
        .order_by(Assessment.assessment_kind.asc(), Assessment.slug.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], int(row[1]), int(row[2])) for row in rows]


async def get_published_assessment_by_slug(
    session: AsyncSession,
    *,
    slug: str,
) -> Assessment | None:
    stmt = (
        select(Assessment)
        .where(
            Assessment.slug == slug,
            Assessment.status.in_(allowed_content_statuses()),
        )
        .limit(1)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def list_assessment_questions(
    session: AsyncSession,
    *,
    assessment_id: uuid.UUID,
) -> list[tuple[AssessmentQuestion, PracticeQuestion]]:
    """Return ordered student-visible questions belonging to an assessment."""
    stmt = (
        select(AssessmentQuestion, PracticeQuestion)
        .join(PracticeQuestion, PracticeQuestion.id == AssessmentQuestion.question_id)
        .where(
            AssessmentQuestion.assessment_id == assessment_id,
            PracticeQuestion.status.in_(allowed_content_statuses()),
            PracticeQuestion.origin_kind != "ai_draft",
        )
        .order_by(AssessmentQuestion.sequence_order.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], row[1]) for row in rows]


async def create_assessment_session(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    assessment_id: uuid.UUID,
    started_at: datetime,
    expires_at: datetime,
    total_points: int,
) -> AssessmentSession:
    row = AssessmentSession(
        user_id=user_id,
        assessment_id=assessment_id,
        status="in_progress",
        started_at=started_at,
        expires_at=expires_at,
        submitted_at=None,
        earned_points=0,
        total_points=total_points,
        score_pct=0,
        passed=False,
    )
    session.add(row)
    await session.flush()
    return row


async def list_user_sessions(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> list[tuple[AssessmentSession, Assessment]]:
    """Return assessment session history strictly scoped to ``user_id``."""
    stmt = (
        select(AssessmentSession, Assessment)
        .join(Assessment, Assessment.id == AssessmentSession.assessment_id)
        .where(AssessmentSession.user_id == user_id)
        .order_by(AssessmentSession.started_at.desc(), AssessmentSession.id.desc())
    )
    rows = (await session.execute(stmt)).all()
    return [(row[0], row[1]) for row in rows]


async def get_user_session_with_assessment(
    session: AsyncSession,
    *,
    session_id: uuid.UUID,
    user_id: uuid.UUID,
    for_update: bool = False,
) -> tuple[AssessmentSession, Assessment] | None:
    """Fetch a session strictly owned by ``user_id`` (optionally locked for update)."""
    stmt = (
        select(AssessmentSession, Assessment)
        .join(Assessment, Assessment.id == AssessmentSession.assessment_id)
        .where(
            AssessmentSession.id == session_id,
            AssessmentSession.user_id == user_id,
        )
        .limit(1)
    )
    if for_update:
        stmt = stmt.with_for_update(of=AssessmentSession)
    row = (await session.execute(stmt)).first()
    return (row[0], row[1]) if row is not None else None


async def list_session_responses(
    session: AsyncSession,
    *,
    session_id: uuid.UUID,
) -> list[AssessmentResponse]:
    stmt = select(AssessmentResponse).where(AssessmentResponse.session_id == session_id)
    return list((await session.execute(stmt)).scalars().all())


async def insert_session_responses(
    session: AsyncSession,
    responses: list[AssessmentResponse],
) -> None:
    if not responses:
        return
    session.add_all(responses)
    await session.flush()
