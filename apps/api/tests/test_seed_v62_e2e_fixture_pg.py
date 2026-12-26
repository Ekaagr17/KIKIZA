"""PostgreSQL integration tests for the isolated synthetic v6.2 E2E fixture seeder."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from seed_demo import seed_demo_data  # noqa: E402
from seed_v62_e2e_fixture import (  # noqa: E402
    FIXTURE_SOURCE_CODE,
    FIXTURE_SUBJECT_CODE,
    FIXTURE_SUBJECT_SLUG,
    FIXTURE_TOPIC_SLUG,
    cleanup_v62_e2e_fixture,
    seed_v62_e2e_fixture,
)

from praxis_api.modules.curriculum.models import (  # noqa: E402
    CurriculumSource,
    Subject,
    Topic,
    TopicContentBlock,
)
from praxis_api.modules.practice.models import PracticeQuestion  # noqa: E402


def _test_db_url() -> str:
    url = os.environ.get("PRAXIS_TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("PRAXIS_TEST_DATABASE_URL not set")
    if url.rstrip("/").endswith("/praxis"):
        pytest.skip("Refusing to mutate the 'praxis' dev database in pytest")
    return url


def test_v62_e2e_fixture_is_idempotent_isolated_and_cleanly_removable() -> None:
    engine = create_engine(_test_db_url())
    try:
        with Session(engine) as session:
            # Ensure baseline demo curriculum exists without altering it.
            seed_demo_data(session)
            demo_before = session.execute(
                select(Subject).where(Subject.slug == "cs-foundations-demo")
            ).scalar_one()

            # Start clean for this fixture.
            cleanup_v62_e2e_fixture(session)

            # First seed creates exact synthetic rows.
            first = seed_v62_e2e_fixture(session)
            assert first == {
                "subjects": 1,
                "units": 1,
                "topics": 1,
                "blocks": 4,
                "questions": 2,
            }

            # Second seed is a pure no-op (idempotent).
            second = seed_v62_e2e_fixture(session)
            assert second == {
                "subjects": 0,
                "units": 0,
                "topics": 0,
                "blocks": 0,
                "questions": 0,
            }

            subject = session.execute(
                select(Subject).where(Subject.slug == FIXTURE_SUBJECT_SLUG)
            ).scalar_one()
            assert subject.code == FIXTURE_SUBJECT_CODE
            assert subject.is_demo is True
            assert subject.sequence_order == 99

            topic = session.execute(
                select(Topic).where(Topic.slug == FIXTURE_TOPIC_SLUG)
            ).scalar_one()
            blocks = (
                session.execute(
                    select(TopicContentBlock).where(TopicContentBlock.topic_id == topic.id)
                )
                .scalars()
                .all()
            )
            assert len(blocks) == 4
            assert sum(1 for b in blocks if b.pillar == "learn") == 1
            assert sum(1 for b in blocks if b.pillar == "visualize") == 3

            questions = (
                session.execute(
                    select(PracticeQuestion)
                    .where(PracticeQuestion.topic_id == topic.id)
                    .order_by(PracticeQuestion.sequence_order.asc())
                )
                .scalars()
                .all()
            )
            assert [q.code for q in questions] == ["v62-ms", "v62-num"]
            assert [q.question_type for q in questions] == ["multi_select", "numerical"]
            assert questions[0].correct_indices_json == [0, 2]
            assert questions[1].tolerance is not None

            # Cleanup removes ONLY the isolated fixture, preserving demo subject.
            removed = cleanup_v62_e2e_fixture(session)
            assert removed == {"subjects_deleted": 1, "sources_deleted": 1}
            assert (
                session.execute(
                    select(Subject).where(Subject.slug == FIXTURE_SUBJECT_SLUG)
                ).scalar_one_or_none()
                is None
            )
            assert (
                session.execute(
                    select(CurriculumSource).where(
                        CurriculumSource.document_code == FIXTURE_SOURCE_CODE
                    )
                ).scalar_one_or_none()
                is None
            )
            assert (
                session.execute(
                    select(Subject).where(Subject.id == demo_before.id)
                ).scalar_one_or_none()
                is not None
            )
    finally:
        engine.dispose()
