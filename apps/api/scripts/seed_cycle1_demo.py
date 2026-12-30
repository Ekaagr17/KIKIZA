"""Idempotent synthetic demo seed for Cycle 1 (gamification, assessments, SM-2 cards).

Contains strictly synthetic demonstration content — ZERO official UPES syllabus material.
Safe to run repeatedly against local dev PostgreSQL 18.
"""

import asyncio
import sys

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from kikiza_api.core.config import get_settings
from kikiza_api.db import session as db_session
from kikiza_api.modules.assessments.models import Assessment, AssessmentQuestion
from kikiza_api.modules.curriculum.models import Topic
from kikiza_api.modules.gamification.models import Achievement, Challenge
from kikiza_api.modules.practice.models import PracticeQuestion
from kikiza_api.modules.revision.models import RevisionCard

ACHIEVEMENTS = [
    ("first-steps", "First Steps", "Complete your first topic.", "topics_completed", 1, 25),
    (
        "sharp-mind",
        "Sharp Mind",
        "Answer 3 practice questions correctly.",
        "practice_correct",
        3,
        40,
    ),
    ("streak-3", "Three-Day Rhythm", "Maintain a 3-day learning streak.", "streak_days", 3, 50),
    ("xp-100", "Century Club", "Earn 100 total XP.", "xp_total", 100, 30),
    (
        "challenger",
        "Challenge Finisher",
        "Complete 1 daily or weekly challenge.",
        "challenges_completed",
        1,
        45,
    ),
]

CHALLENGES = [
    (
        "daily-practice-2",
        "Daily Practice Pair",
        "Answer 2 practice questions correctly today.",
        "daily",
        "practice_correct",
        2,
        30,
    ),
    (
        "daily-revise-2",
        "Daily Recall Sprint",
        "Review 2 flashcards today.",
        "daily",
        "revision_reviews",
        2,
        25,
    ),
    (
        "weekly-topics-3",
        "Weekly Topic Push",
        "Complete 3 approved topics this week.",
        "weekly",
        "topics_completed",
        3,
        75,
    ),
]

FLASHCARDS = [
    (
        "binary-search",
        "Why does binary search write mid = low + (high - low) // 2 instead of (low + high) // 2?",
        (
            "In fixed-width integer languages (C/C++/Java), low + high can overflow. "
            "Subtracting first keeps intermediate values in bounds."
        ),
        "foundational",
    ),
    (
        "binary-search",
        "What precondition MUST hold for binary search to be correct?",
        "The array must be sorted according to the comparison order used by the search.",
        "introductory",
    ),
    (
        "linear-search",
        "What is the worst-case number of comparisons for linear search on n elements?",
        "n comparisons — when the target is at the last index or absent from the list.",
        "introductory",
    ),
    (
        "binary-search",
        "When target < arr[mid] in ascending binary search, how do you update high?",
        "Set high = mid - 1, discarding mid and every index strictly greater than mid.",
        "foundational",
    ),
]


async def seed() -> None:
    cfg = get_settings()
    if not cfg.database_url:
        raise RuntimeError("DATABASE_URL must be configured")
    db_session.init_engine(cfg)
    try:
        sf = db_session.get_session_factory()
        assert sf is not None
        async with sf() as s:
            for code, title, desc, kind, threshold, xp_reward in ACHIEVEMENTS:
                await s.execute(
                    pg_insert(Achievement)
                    .values(
                        code=code,
                        title=title,
                        description=desc,
                        criteria_kind=kind,
                        threshold=threshold,
                        xp_reward=xp_reward,
                        is_active=True,
                    )
                    .on_conflict_do_nothing(index_elements=[Achievement.code])
                )

            for code, title, desc, ckind, mkind, target, xp_reward in CHALLENGES:
                await s.execute(
                    pg_insert(Challenge)
                    .values(
                        code=code,
                        title=title,
                        description=desc,
                        challenge_kind=ckind,
                        metric_kind=mkind,
                        target_count=target,
                        xp_reward=xp_reward,
                        is_active=True,
                    )
                    .on_conflict_do_nothing(index_elements=[Challenge.code])
                )

            # Seed published demo quiz linked to binary-search questions if present.
            bs_topic = (
                await s.execute(select(Topic).where(Topic.slug == "binary-search").limit(1))
            ).scalar_one_or_none()
            if bs_topic is not None:
                existing_assess = (
                    await s.execute(
                        select(Assessment)
                        .where(Assessment.slug == "binary-search-quiz-demo")
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if existing_assess is None:
                    existing_assess = Assessment(
                        topic_id=bs_topic.id,
                        slug="binary-search-quiz-demo",
                        title="Binary Search Mastery Check (Demo)",
                        description=(
                            "Synthetic timed quiz verifying midpoint bounds and O(log n) reasoning."
                        ),
                        assessment_kind="topic_quiz",
                        time_limit_minutes=10,
                        passing_score_pct=60,
                        status="published",
                        is_demo=True,
                    )
                    s.add(existing_assess)
                    await s.flush()

                bs_questions = (
                    (
                        await s.execute(
                            select(PracticeQuestion)
                            .where(
                                PracticeQuestion.topic_id == bs_topic.id,
                                PracticeQuestion.status == "published",
                            )
                            .order_by(PracticeQuestion.sequence_order.asc())
                        )
                    )
                    .scalars()
                    .all()
                )
                for idx, q in enumerate(bs_questions):
                    await s.execute(
                        pg_insert(AssessmentQuestion)
                        .values(
                            assessment_id=existing_assess.id,
                            question_id=q.id,
                            sequence_order=idx,
                            points=5,
                        )
                        .on_conflict_do_nothing(
                            constraint="uq_assessment_questions_assessment_question"
                        )
                    )

            # Seed synthetic shared published SM-2 flashcards.
            for slug, front, back, diff in FLASHCARDS:
                topic = (
                    await s.execute(select(Topic).where(Topic.slug == slug).limit(1))
                ).scalar_one_or_none()
                if topic is None:
                    continue
                exists = (
                    await s.execute(
                        select(RevisionCard.id)
                        .where(
                            RevisionCard.topic_id == topic.id,
                            RevisionCard.owner_user_id.is_(None),
                            RevisionCard.front_text == front,
                        )
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if exists is None:
                    s.add(
                        RevisionCard(
                            topic_id=topic.id,
                            owner_user_id=None,
                            front_text=front,
                            back_text=back,
                            difficulty=diff,
                            origin_kind="demo",
                            status="published",
                        )
                    )

            await s.commit()
        print("Cycle 1 synthetic demo data seeded cleanly.")
    finally:
        await db_session.dispose_engine()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.run(seed(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(seed())
