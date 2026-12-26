"""Service orchestration for authenticated student topic progress."""

import uuid
from typing import cast

from sqlalchemy.ext.asyncio import AsyncSession

from praxis_api.modules.curriculum import repository as curriculum_repo
from praxis_api.modules.gamification import service as gamification_service
from praxis_api.modules.progress import repository
from praxis_api.modules.progress.schemas import (
    BookmarkItem,
    BookmarkListResponse,
    ContentIssueResponse,
    IssueCategory,
    IssueStatus,
    NoteDeleteResponse,
    NoteSearchItem,
    NoteSearchResponse,
    ProgressStatus,
    ReadingPositionResponse,
    RecentLessonItem,
    SemesterCompletionItem,
    SingleTopicProgressResponse,
    StudentAnalyticsResponse,
    StudentProgressSummaryResponse,
    SubjectCompletionItem,
    TopicBookmarkStateResponse,
    TopicNoteResponse,
    TopicProgressItem,
    WeakTopicItem,
)


class ProgressTopicNotFoundError(LookupError):
    """Raised when an approved topic does not exist."""


async def get_progress_summary(
    session: AsyncSession, *, user_id: uuid.UUID
) -> StudentProgressSummaryResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        return StudentProgressSummaryResponse(
            total_approved_topics=0,
            completed_topics=0,
            in_progress_topics=0,
            total_attempts=0,
            correct_attempts=0,
            items=[],
        )

    (
        total_approved,
        rows,
        total_attempts,
        correct_attempts,
    ) = await repository.get_user_progress_overview(
        session, user_id=user_id, curriculum_version_id=version.id
    )
    items = [
        TopicProgressItem(
            topic_id=prog.topic_id,
            topic_slug=topic.slug,
            topic_title=topic.title,
            subject_slug=subject.slug,
            subject_title=subject.title,
            semester_number=semester.semester_number,
            status=cast(ProgressStatus, prog.status),
            completed_at=prog.completed_at,
            last_viewed_at=prog.last_viewed_at,
        )
        for prog, topic, subject, semester in rows
    ]
    completed = sum(1 for item in items if item.status == "completed")
    in_progress = sum(1 for item in items if item.status == "in_progress")
    return StudentProgressSummaryResponse(
        total_approved_topics=total_approved,
        completed_topics=completed,
        in_progress_topics=in_progress,
        total_attempts=total_attempts,
        correct_attempts=correct_attempts,
        items=items,
    )


async def get_single_topic_progress(
    session: AsyncSession, *, user_id: uuid.UUID, topic_slug: str
) -> SingleTopicProgressResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise ProgressTopicNotFoundError("No approved curriculum version is available")

    found = await curriculum_repo.get_approved_topic_context(session, version.id, topic_slug)
    if found is None:
        raise ProgressTopicNotFoundError("Topic not found")

    topic, _, _, _ = found
    row, attempt_count, correct_count = await repository.get_user_topic_progress(
        session, user_id=user_id, topic_id=topic.id
    )
    if row is None:
        return SingleTopicProgressResponse(
            topic_slug=topic.slug,
            status="not_started",
            completed_at=None,
            last_viewed_at=None,
            attempt_count=attempt_count,
            correct_count=correct_count,
        )
    return SingleTopicProgressResponse(
        topic_slug=topic.slug,
        status=cast(ProgressStatus, row.status),
        completed_at=row.completed_at,
        last_viewed_at=row.last_viewed_at,
        attempt_count=attempt_count,
        correct_count=correct_count,
    )


async def set_topic_progress(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_slug: str,
    status: ProgressStatus,
) -> SingleTopicProgressResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise ProgressTopicNotFoundError("No approved curriculum version is available")

    found = await curriculum_repo.get_approved_topic_context(session, version.id, topic_slug)
    if found is None:
        raise ProgressTopicNotFoundError("Topic not found")

    topic, _, _, _ = found
    row = await repository.upsert_topic_progress(
        session, user_id=user_id, topic_id=topic.id, status=status
    )
    if status == "completed":
        await gamification_service.award_xp_event(
            session,
            user_id=user_id,
            source_type="topic_complete",
            source_ref_id=str(topic.id),
            idempotency_key=f"topic_complete:{user_id}:{topic.id}",
            base_xp=25,
        )
    await session.commit()
    _, attempt_count, correct_count = await repository.get_user_topic_progress(
        session, user_id=user_id, topic_id=topic.id
    )
    return SingleTopicProgressResponse(
        topic_slug=topic.slug,
        status=cast(ProgressStatus, row.status),
        completed_at=row.completed_at,
        last_viewed_at=row.last_viewed_at,
        attempt_count=attempt_count,
        correct_count=correct_count,
    )


async def _resolve_approved_topic_id(
    session: AsyncSession, *, topic_slug: str
) -> tuple[uuid.UUID, str]:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        raise ProgressTopicNotFoundError("No approved curriculum version is available")
    found = await curriculum_repo.get_approved_topic_context(session, version.id, topic_slug)
    if found is None:
        raise ProgressTopicNotFoundError("Topic not found")
    topic, _, _, _ = found
    return topic.id, topic.slug


async def get_bookmarks(session: AsyncSession, *, user_id: uuid.UUID) -> BookmarkListResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        return BookmarkListResponse(items=[], total=0)
    rows = await repository.list_user_bookmarks(
        session, user_id=user_id, curriculum_version_id=version.id
    )
    items = [
        BookmarkItem(
            topic_id=bm.topic_id,
            topic_slug=topic.slug,
            topic_title=topic.title,
            subject_slug=subject.slug,
            subject_title=subject.title,
            semester_number=semester.semester_number,
            created_at=bm.created_at,
        )
        for bm, topic, subject, semester in rows
    ]
    return BookmarkListResponse(items=items, total=len(items))


async def get_topic_bookmark_state(
    session: AsyncSession, *, user_id: uuid.UUID, topic_slug: str
) -> TopicBookmarkStateResponse:
    topic_id, slug = await _resolve_approved_topic_id(session, topic_slug=topic_slug)
    bm = await repository.get_user_bookmark(session, user_id=user_id, topic_id=topic_id)
    return TopicBookmarkStateResponse(topic_slug=slug, bookmarked=bm is not None)


async def set_topic_bookmark(
    session: AsyncSession, *, user_id: uuid.UUID, topic_slug: str, bookmarked: bool
) -> TopicBookmarkStateResponse:
    topic_id, slug = await _resolve_approved_topic_id(session, topic_slug=topic_slug)
    if bookmarked:
        await repository.add_user_bookmark(session, user_id=user_id, topic_id=topic_id)
    else:
        await repository.remove_user_bookmark(session, user_id=user_id, topic_id=topic_id)
    await session.commit()
    return TopicBookmarkStateResponse(topic_slug=slug, bookmarked=bookmarked)


async def get_topic_note(
    session: AsyncSession, *, user_id: uuid.UUID, topic_slug: str
) -> TopicNoteResponse:
    topic_id, slug = await _resolve_approved_topic_id(session, topic_slug=topic_slug)
    note = await repository.get_user_topic_note(session, user_id=user_id, topic_id=topic_id)
    if note is None:
        return TopicNoteResponse(topic_slug=slug, body_markdown="", updated_at=None)
    return TopicNoteResponse(
        topic_slug=slug, body_markdown=note.body_markdown, updated_at=note.updated_at
    )


async def save_topic_note(
    session: AsyncSession, *, user_id: uuid.UUID, topic_slug: str, body_markdown: str
) -> TopicNoteResponse:
    topic_id, slug = await _resolve_approved_topic_id(session, topic_slug=topic_slug)
    note = await repository.upsert_user_topic_note(
        session, user_id=user_id, topic_id=topic_id, body_markdown=body_markdown
    )
    await session.commit()
    return TopicNoteResponse(
        topic_slug=slug, body_markdown=note.body_markdown, updated_at=note.updated_at
    )


async def report_topic_issue(
    session: AsyncSession,
    *,
    user_id: uuid.UUID,
    topic_slug: str,
    category: IssueCategory,
    description: str,
) -> ContentIssueResponse:
    topic_id, slug = await _resolve_approved_topic_id(session, topic_slug=topic_slug)
    report = await repository.create_content_issue_report(
        session,
        user_id=user_id,
        topic_id=topic_id,
        category=category,
        description=description.strip(),
    )
    await session.commit()
    return ContentIssueResponse(
        id=report.id,
        topic_slug=slug,
        category=cast(IssueCategory, report.category),
        status=cast(IssueStatus, report.status),
        created_at=report.created_at,
    )


async def delete_topic_note(
    session: AsyncSession, *, user_id: uuid.UUID, topic_slug: str
) -> NoteDeleteResponse:
    topic_id, slug = await _resolve_approved_topic_id(session, topic_slug=topic_slug)
    deleted = await repository.delete_user_topic_note(session, user_id=user_id, topic_id=topic_id)
    await session.commit()
    return NoteDeleteResponse(topic_slug=slug, deleted=deleted)


async def search_my_notes(
    session: AsyncSession, *, user_id: uuid.UUID, query: str | None = None
) -> NoteSearchResponse:
    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        return NoteSearchResponse(items=[], total=0)
    rows = await repository.search_user_notes(
        session, user_id=user_id, curriculum_version_id=version.id, query=query
    )
    items = [
        NoteSearchItem(
            topic_slug=t.slug,
            topic_title=t.title,
            subject_slug=s.slug,
            subject_title=s.title,
            semester_number=sem.semester_number,
            body_markdown=n.body_markdown,
            updated_at=n.updated_at,
        )
        for n, t, s, sem in rows
    ]
    return NoteSearchResponse(items=items, total=len(items))


async def save_reading_position(
    session: AsyncSession, *, user_id: uuid.UUID, topic_slug: str, scroll_pct: int
) -> ReadingPositionResponse:
    topic_id, slug = await _resolve_approved_topic_id(session, topic_slug=topic_slug)
    row = await repository.upsert_reading_position(
        session, user_id=user_id, topic_id=topic_id, scroll_pct=scroll_pct
    )
    await session.commit()
    return ReadingPositionResponse(
        topic_slug=slug, scroll_pct=row.scroll_pct, last_viewed_at=row.last_viewed_at
    )


async def get_student_analytics(
    session: AsyncSession, *, user_id: uuid.UUID
) -> StudentAnalyticsResponse:
    from datetime import UTC, datetime

    from sqlalchemy import Integer, case, func, select

    from praxis_api.core.content_policy import allowed_hierarchy_statuses
    from praxis_api.modules.assessments.models import AssessmentSession
    from praxis_api.modules.curriculum.models import Semester, Subject, Topic, Unit
    from praxis_api.modules.practice.models import PracticeQuestion, QuestionAttempt
    from praxis_api.modules.progress.models import StudentTopicProgress
    from praxis_api.modules.revision import repository as rev_repo
    from praxis_api.modules.revision.models import RevisionReview

    version = await curriculum_repo.get_active_curriculum_version(session)
    if version is None:
        return StudentAnalyticsResponse(
            total_topics=0,
            viewed_topics=0,
            completed_topics=0,
            total_attempts=0,
            correct_attempts=0,
            accuracy_pct=None,
            completed_assessments=0,
            unfinished_assessments=0,
            due_flashcards=0,
            total_reviews=0,
            semesters=[],
            subjects=[],
            weak_topics=[],
            recent_lessons=[],
        )

    allowed = allowed_hierarchy_statuses()
    # All visible topics in active curriculum + user's progress rows
    topic_rows = (
        await session.execute(
            select(Topic, Subject, Semester)
            .join(Unit, Unit.id == Topic.unit_id)
            .join(Subject, Subject.id == Unit.subject_id)
            .join(Semester, Semester.id == Subject.semester_id)
            .where(
                Semester.curriculum_version_id == version.id,
                Topic.status.in_(allowed),
                Unit.status.in_(allowed),
                Subject.status.in_(allowed),
            )
            .order_by(Semester.semester_number.asc(), Subject.sequence_order.asc())
        )
    ).all()
    prog_rows = (
        (
            await session.execute(
                select(StudentTopicProgress).where(StudentTopicProgress.user_id == user_id)
            )
        )
        .scalars()
        .all()
    )
    prog_by_topic = {p.topic_id: p for p in prog_rows}

    sem_totals: dict[int, list[int]] = {}
    subj_totals: dict[str, tuple[str, str, int, list[int]]] = {}
    completed_topics = 0
    viewed_topics = 0
    recent: list[RecentLessonItem] = []

    for t, s, sem in topic_rows:
        sn = sem.semester_number
        sem_totals.setdefault(sn, [0, 0])[0] += 1
        st_entry = subj_totals.setdefault(s.slug, (s.code, s.title, sn, [0, 0]))
        st_entry[3][0] += 1
        p = prog_by_topic.get(t.id)
        if p is not None:
            viewed_topics += 1
            if p.status == "completed":
                completed_topics += 1
                sem_totals[sn][1] += 1
                st_entry[3][1] += 1
            recent.append(
                RecentLessonItem(
                    topic_slug=t.slug,
                    topic_title=t.title,
                    subject_slug=s.slug,
                    subject_title=s.title,
                    status=cast(ProgressStatus, p.status),
                    scroll_pct=p.scroll_pct,
                    last_viewed_at=p.last_viewed_at,
                )
            )
    recent.sort(key=lambda r: r.last_viewed_at, reverse=True)

    # Attempts & weak topics
    att_stats = (
        await session.execute(
            select(
                func.count(QuestionAttempt.id),
                func.coalesce(func.sum(case((QuestionAttempt.is_correct, 1), else_=0)), 0),
            ).where(QuestionAttempt.user_id == user_id)
        )
    ).one()
    total_attempts = int(att_stats[0])
    correct_attempts = int(att_stats[1])
    accuracy_pct = round((correct_attempts / total_attempts) * 100) if total_attempts > 0 else None

    weak_rows = (
        await session.execute(
            select(
                Topic.slug,
                Topic.title,
                Subject.title,
                func.count(QuestionAttempt.id).label("cnt"),
                func.sum(case((QuestionAttempt.is_correct, 1), else_=0).cast(Integer)).label("ok"),
            )
            .join(PracticeQuestion, PracticeQuestion.id == QuestionAttempt.question_id)
            .join(Topic, Topic.id == PracticeQuestion.topic_id)
            .join(Unit, Unit.id == Topic.unit_id)
            .join(Subject, Subject.id == Unit.subject_id)
            .where(QuestionAttempt.user_id == user_id)
            .group_by(Topic.slug, Topic.title, Subject.title)
        )
    ).all()
    weak_topics = [
        WeakTopicItem(
            topic_slug=str(w[0]),
            topic_title=str(w[1]),
            subject_title=str(w[2]),
            attempts=int(w[3]),
            accuracy_pct=round((int(w[4] or 0) / int(w[3])) * 100),
        )
        for w in weak_rows
        if int(w[3]) > 0 and (int(w[4] or 0) / int(w[3])) < 0.7
    ]
    weak_topics.sort(key=lambda w: (w.accuracy_pct, -w.attempts))

    # Assessments
    assess_counts = (
        await session.execute(
            select(
                func.coalesce(
                    func.sum(case((AssessmentSession.status == "submitted", 1), else_=0)), 0
                ),
                func.coalesce(
                    func.sum(case((AssessmentSession.status == "in_progress", 1), else_=0)), 0
                ),
            ).where(AssessmentSession.user_id == user_id)
        )
    ).one()

    # Revision
    due_cards = await rev_repo.list_due_cards(
        session,
        user_id=user_id,
        curriculum_version_id=version.id,
        now=datetime.now(UTC),
    )
    total_reviews = int(
        (
            await session.execute(
                select(func.count(RevisionReview.id)).where(RevisionReview.user_id == user_id)
            )
        ).scalar_one()
    )

    return StudentAnalyticsResponse(
        total_topics=len(topic_rows),
        viewed_topics=viewed_topics,
        completed_topics=completed_topics,
        total_attempts=total_attempts,
        correct_attempts=correct_attempts,
        accuracy_pct=accuracy_pct,
        completed_assessments=int(assess_counts[0]),
        unfinished_assessments=int(assess_counts[1]),
        due_flashcards=len(due_cards),
        total_reviews=total_reviews,
        semesters=[
            SemesterCompletionItem(
                semester_number=sn, total_topics=vals[0], completed_topics=vals[1]
            )
            for sn, vals in sorted(sem_totals.items())
        ],
        subjects=[
            SubjectCompletionItem(
                subject_slug=slug,
                subject_code=info[0],
                subject_title=info[1],
                semester_number=info[2],
                total_topics=info[3][0],
                completed_topics=info[3][1],
            )
            for slug, info in subj_totals.items()
        ],
        weak_topics=weak_topics[:8],
        recent_lessons=recent[:6],
    )
