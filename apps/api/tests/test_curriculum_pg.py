"""Real PostgreSQL 18 integration tests for the 9-table curriculum foundation.

Runs against ``KIKIZA_TEST_DATABASE_URL`` (skipped cleanly when unset).
Uses ``loop_factory=asyncio.SelectorEventLoop`` on Windows so ``psycopg`` v3 async
works natively under Python 3.14 without deprecated event-loop policy APIs.
"""

import asyncio
import os
import sys
import uuid
from collections.abc import Coroutine, Iterator
from pathlib import Path
from typing import Any

import pytest
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.orm import Session

from kikiza_api.core.config import Settings, get_settings
from kikiza_api.db import session as db_session
from kikiza_api.main import create_app
from kikiza_api.modules.curriculum import repository
from kikiza_api.modules.curriculum.models import (
    CurriculumSource,
    CurriculumSourceRef,
    CurriculumVersion,
    Semester,
    Subject,
    Topic,
    TopicContentBlock,
    Unit,
)

TEST_DB_URL = os.environ.get("KIKIZA_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(
    not TEST_DB_URL,
    reason="Set KIKIZA_TEST_DATABASE_URL to run PostgreSQL 18 integration tests.",
)


def _run_async[T](coro: Coroutine[Any, Any, T]) -> T:
    if sys.platform == "win32":
        return asyncio.run(coro, loop_factory=asyncio.SelectorEventLoop)
    return asyncio.run(coro)


@pytest.fixture(scope="module")
def migrated_pg_url() -> Iterator[str]:
    assert TEST_DB_URL is not None
    api_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(api_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(api_dir / "alembic"))

    prev_db_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = TEST_DB_URL
    get_settings.cache_clear()
    try:
        # Exercise full up -> down -> up migration reversibility on live PostgreSQL 18.
        command.upgrade(alembic_cfg, "head")
        command.downgrade(alembic_cfg, "base")
        command.upgrade(alembic_cfg, "head")
        yield TEST_DB_URL
    finally:
        if prev_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev_db_url
        get_settings.cache_clear()


@pytest.fixture
def sync_session(migrated_pg_url: str) -> Iterator[Session]:
    engine = create_engine(migrated_pg_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "TRUNCATE curriculum_source_refs, curriculum_sources, topic_content_blocks, "
                "topic_prerequisites, topics, units, subjects, semesters, curriculum_versions "
                "CASCADE"
            )
        )
    try:
        with Session(engine) as session:
            yield session
    finally:
        engine.dispose()


def _create_base_hierarchy(
    session: Session, *, status: str = "approved", is_demo: bool = True
) -> tuple[CurriculumVersion, Semester, Subject, Unit, Topic, Topic]:
    cv = CurriculumVersion(
        programme_key="btech-cse",
        version_code=f"v-{uuid.uuid4().hex[:8]}",
        title="Test Version",
        status=status,
        is_demo=is_demo,
    )
    session.add(cv)
    session.flush()

    sem = Semester(
        curriculum_version_id=cv.id,
        semester_number=1,
        title="Semester 1",
        sequence_order=0,
    )
    session.add(sem)
    session.flush()

    subj = Subject(
        semester_id=sem.id,
        code="CS-101",
        slug="cs-foundations-test",
        title="CS Foundations",
        sequence_order=0,
        status=status,
        is_demo=is_demo,
    )
    session.add(subj)
    session.flush()

    unit = Unit(
        subject_id=subj.id,
        unit_number=1,
        title="Searching",
        sequence_order=0,
        status=status,
        is_demo=is_demo,
    )
    session.add(unit)
    session.flush()

    t1 = Topic(
        unit_id=unit.id,
        slug="linear-search",
        title="Linear Search",
        sequence_order=0,
        status=status,
        is_demo=is_demo,
    )
    t2 = Topic(
        unit_id=unit.id,
        slug="binary-search",
        title="Binary Search",
        sequence_order=1,
        status=status,
        is_demo=is_demo,
    )
    session.add_all([t1, t2])
    session.commit()
    return cv, sem, subj, unit, t1, t2


def test_db_rejects_invalid_semester_number_and_duplicate_order(sync_session: Session) -> None:
    cv = CurriculumVersion(
        programme_key="btech-cse", version_code="dup-test", title="Dup Test", status="draft"
    )
    sync_session.add(cv)
    sync_session.flush()

    bad_sem = Semester(
        curriculum_version_id=cv.id, semester_number=9, title="Bad", sequence_order=0
    )
    sync_session.add(bad_sem)
    with pytest.raises(IntegrityError):
        sync_session.flush()
    sync_session.rollback()

    cv2 = CurriculumVersion(
        programme_key="btech-cse", version_code="dup-test-2", title="Dup Test 2", status="draft"
    )
    sync_session.add(cv2)
    sync_session.flush()
    sync_session.add(
        Semester(curriculum_version_id=cv2.id, semester_number=1, title="S1", sequence_order=0)
    )
    sync_session.flush()
    sync_session.add(
        Semester(curriculum_version_id=cv2.id, semester_number=2, title="S2", sequence_order=0)
    )
    with pytest.raises(IntegrityError):
        sync_session.flush()
    sync_session.rollback()


def test_provenance_ref_enforces_exactly_one_target_fk(sync_session: Session) -> None:
    cv, _sem, subj, _unit, _t1, _t2 = _create_base_hierarchy(sync_session)
    source = CurriculumSource(
        source_type="demo_synthetic",
        title="Synthetic Test Source",
        license_classification="demo_synthetic",
    )
    sync_session.add(source)
    sync_session.flush()

    sync_session.add(CurriculumSourceRef(source_id=source.id, import_method="seed_demo"))
    with pytest.raises(IntegrityError):
        sync_session.flush()
    sync_session.rollback()

    source2 = CurriculumSource(
        source_type="demo_synthetic",
        title="Synthetic Test Source 2",
        license_classification="demo_synthetic",
    )
    sync_session.add(source2)
    sync_session.flush()
    sync_session.add(
        CurriculumSourceRef(
            source_id=source2.id,
            curriculum_version_id=cv.id,
            subject_id=subj.id,
            import_method="seed_demo",
        )
    )
    with pytest.raises(IntegrityError):
        sync_session.flush()
    sync_session.rollback()


def test_sha256_check_and_self_prerequisite_check(sync_session: Session) -> None:
    _cv, _sem, _subj, _unit, t1, _t2 = _create_base_hierarchy(sync_session)
    sync_session.add(
        CurriculumSource(
            source_type="demo_synthetic",
            title="Bad Hash Source",
            file_sha256="not-a-sha256",
            license_classification="demo_synthetic",
        )
    )
    with pytest.raises(IntegrityError):
        sync_session.flush()
    sync_session.rollback()

    with pytest.raises(IntegrityError):
        sync_session.execute(
            text(
                "INSERT INTO topic_prerequisites (topic_id, prerequisite_topic_id) VALUES (:t, :t)"
            ),
            {"t": t1.id},
        )
        sync_session.flush()
    sync_session.rollback()


def test_prerequisite_cycle_prevention_with_recursive_cte(
    sync_session: Session, migrated_pg_url: str
) -> None:
    _cv, _sem, _subj, unit, t1, t2 = _create_base_hierarchy(sync_session)
    t3 = Topic(
        unit_id=unit.id,
        slug="ternary-search",
        title="Ternary Search",
        sequence_order=2,
        status="approved",
        is_demo=True,
    )
    sync_session.add(t3)
    sync_session.commit()

    async def run_cycle_checks() -> None:
        engine = create_async_engine(migrated_pg_url)
        factory = async_sessionmaker(engine, expire_on_commit=False)
        try:
            async with factory() as s:
                await repository.add_prerequisite_edge_checked(
                    s, topic_id=t2.id, prerequisite_topic_id=t1.id
                )
                await repository.add_prerequisite_edge_checked(
                    s, topic_id=t3.id, prerequisite_topic_id=t2.id
                )
                await s.commit()

            async with factory() as s:
                with pytest.raises(repository.PrerequisiteCycleError):
                    await repository.add_prerequisite_edge_checked(
                        s, topic_id=t1.id, prerequisite_topic_id=t3.id
                    )
                await s.rollback()

            async with factory() as s:
                with pytest.raises(repository.PrerequisiteCycleError):
                    await repository.add_prerequisite_edge_checked(
                        s, topic_id=t1.id, prerequisite_topic_id=t1.id
                    )
                await s.rollback()
        finally:
            await engine.dispose()

    _run_async(run_cycle_checks())


def test_api_hides_unapproved_topics_and_ai_draft_blocks(
    sync_session: Session, migrated_pg_url: str
) -> None:
    _cv, sem, subj, unit, t1, t2 = _create_base_hierarchy(sync_session)
    sync_session.add(
        Topic(
            unit_id=unit.id,
            slug="secret-draft-topic",
            title="Draft Topic",
            sequence_order=2,
            status="draft",
            is_demo=True,
        )
    )
    sync_session.add_all(
        [
            TopicContentBlock(
                topic_id=t2.id,
                pillar="learn",
                content_kind="explanation",
                title="Visible Demo Explanation",
                body_markdown="Published explanation.",
                sequence_order=0,
                origin_kind="demo",
                status="published",
            ),
            TopicContentBlock(
                topic_id=t2.id,
                pillar="learn",
                content_kind="explanation",
                title="Hidden AI Draft",
                body_markdown="Must NEVER leak to student endpoints.",
                sequence_order=1,
                origin_kind="ai_draft",
                status="published",
            ),
            TopicContentBlock(
                topic_id=t2.id,
                pillar="learn",
                content_kind="explanation",
                title="Hidden Unpublished Block",
                body_markdown="Must NEVER leak.",
                sequence_order=2,
                origin_kind="authored",
                status="draft",
            ),
        ]
    )
    sync_session.commit()

    async def exercise_api() -> None:
        settings = Settings(
            _env_file=None,
            kikiza_env="test",
            kikiza_log_level="WARNING",
            database_url=migrated_pg_url,
        )
        get_settings.cache_clear()
        app = create_app(settings)
        db_session.init_engine(settings)
        try:
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
                sem_res = await ac.get("/api/v1/semesters")
                assert sem_res.status_code == 200
                assert sem_res.json()["items"][0]["subject_count"] == 1
                assert sem_res.json()["curriculum_version"]["is_demo"] is True

                bad_page = await ac.get(f"/api/v1/semesters/{sem.id}/subjects?limit=101")
                assert bad_page.status_code == 422

                subj_res = await ac.get(f"/api/v1/subjects/{subj.slug}")
                assert subj_res.status_code == 200
                topic_slugs = [t["slug"] for t in subj_res.json()["units"][0]["topics"]]
                assert topic_slugs == [t1.slug, t2.slug]
                assert "secret-draft-topic" not in topic_slugs

                hidden_res = await ac.get("/api/v1/topics/secret-draft-topic")
                assert hidden_res.status_code == 404

                topic_res = await ac.get(f"/api/v1/topics/{t2.slug}")
                assert topic_res.status_code == 200
                block_titles = [b["title"] for b in topic_res.json()["content_blocks"]]
                assert block_titles == ["Visible Demo Explanation"]
        finally:
            await db_session.dispose_engine()
            get_settings.cache_clear()

    _run_async(exercise_api())
