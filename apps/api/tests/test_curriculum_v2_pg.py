"""PostgreSQL 18 integration tests for Milestone 2C.1 curriculum v2 & pack import."""

import asyncio
import importlib.util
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
    CurriculumReviewEvent,
    CurriculumVersion,
    Semester,
    Subject,
    Topic,
    Unit,
)
from kikiza_api.modules.curriculum.pack import load_pack

TEST_DB_URL = os.environ.get("KIKIZA_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(
    not TEST_DB_URL,
    reason="Set KIKIZA_TEST_DATABASE_URL to run PostgreSQL 18 integration tests.",
)


def _run_async[T](coro: Coroutine[Any, Any, T]) -> T:
    if sys.platform == "win32":
        return asyncio.run(coro, loop_factory=asyncio.SelectorEventLoop)
    return asyncio.run(coro)


def _load_import_module() -> Any:
    path = Path(__file__).resolve().parents[1] / "scripts" / "curriculum_import.py"
    spec = importlib.util.spec_from_file_location("curriculum_import", path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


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
        command.upgrade(alembic_cfg, "head")
        yield TEST_DB_URL
    finally:
        if prev_db_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = prev_db_url
        get_settings.cache_clear()


@pytest.fixture()
def clean_curriculum(migrated_pg_url: str) -> Iterator[str]:
    engine = create_engine(migrated_pg_url)
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE TABLE curriculum_review_events, subject_prerequisites, "
                    "question_attempts, student_topic_progress, practice_questions, "
                    "topic_content_blocks, topic_prerequisites, curriculum_source_refs, "
                    "curriculum_sources, topics, units, subjects, semesters, "
                    "curriculum_versions CASCADE"
                )
            )
        yield migrated_pg_url
    finally:
        engine.dispose()


def test_subtopic_ordering_subject_cycles_and_review_event_constraints(
    clean_curriculum: str,
) -> None:
    engine = create_engine(clean_curriculum)
    try:
        with Session(engine) as db:
            cv = CurriculumVersion(
                programme_key="btech-cse",
                version_code="v2-test",
                title="V2 Test",
                status="approved",
                is_demo=True,
            )
            db.add(cv)
            db.flush()
            sem = Semester(
                curriculum_version_id=cv.id,
                semester_number=1,
                title="Sem 1",
                sequence_order=0,
            )
            db.add(sem)
            db.flush()
            s1 = Subject(
                semester_id=sem.id,
                code="C1",
                slug="c1",
                title="Course 1",
                subject_kind="core",
                sequence_order=0,
                status="approved",
                is_demo=True,
            )
            s2 = Subject(
                semester_id=sem.id,
                code="C2",
                slug="c2",
                title="Course 2",
                subject_kind="lab",
                sequence_order=1,
                status="approved",
                is_demo=True,
            )
            s3 = Subject(
                semester_id=sem.id,
                code="C3",
                slug="c3",
                title="Course 3",
                subject_kind="elective",
                sequence_order=2,
                status="approved",
                is_demo=True,
            )
            db.add_all([s1, s2, s3])
            db.flush()
            unit = Unit(
                subject_id=s1.id,
                unit_number=1,
                title="Unit 1",
                sequence_order=0,
                status="approved",
                is_demo=True,
            )
            db.add(unit)
            db.flush()
            root = Topic(
                unit_id=unit.id,
                slug="root-topic",
                title="Root Topic",
                sequence_order=0,
                topic_archetype="algorithm_code",
                status="approved",
                is_demo=True,
            )
            db.add(root)
            db.flush()
            # Subtopic can share sequence_order=0 with root topic thanks to partial unique indexes.
            sub = Topic(
                unit_id=unit.id,
                parent_topic_id=root.id,
                slug="sub-topic",
                title="Sub Topic",
                sequence_order=0,
                topic_archetype="math_derivation",
                status="approved",
                is_demo=True,
            )
            db.add(sub)
            db.commit()
            s1_id, s2_id, s3_id = s1.id, s2.id, s3.id
            root_id = root.id
            cv_id = cv.id

        # Review event CHECK enforces exactly one target FK.
        with pytest.raises(IntegrityError), Session(engine) as db:
            db.add(
                CurriculumReviewEvent(
                    curriculum_version_id=cv_id,
                    subject_id=s1_id,
                    to_status="approved",
                    reviewer_label="tester",
                )
            )
            db.commit()

        # Self-parent CHECK rejected.
        with pytest.raises(IntegrityError), Session(engine) as db:
            db.execute(
                text("UPDATE topics SET parent_topic_id = :id WHERE id = :id"),
                {"id": root_id},
            )
            db.commit()
    finally:
        engine.dispose()

    # Subject prerequisite 3-hop cycle prevention.
    async def _check_cycle() -> None:
        a_engine = create_async_engine(clean_curriculum)
        maker = async_sessionmaker(bind=a_engine, expire_on_commit=False)
        try:
            async with maker() as s:
                await repository.add_subject_prerequisite_edge_checked(
                    s, subject_id=s2_id, prerequisite_subject_id=s1_id
                )
                await repository.add_subject_prerequisite_edge_checked(
                    s, subject_id=s3_id, prerequisite_subject_id=s2_id
                )
                await s.commit()

                with pytest.raises(repository.PrerequisiteCycleError):
                    await repository.add_subject_prerequisite_edge_checked(
                        s, subject_id=s1_id, prerequisite_subject_id=s3_id
                    )
        finally:
            await a_engine.dispose()

    _run_async(_check_cycle())


def test_import_demo_pack_idempotency_and_api_v2_fields(clean_curriculum: str) -> None:
    import_mod = _load_import_module()
    pack_dir = Path(__file__).resolve().parents[3] / "curriculum" / "packs" / "demo-v1"
    pack = load_pack(pack_dir)

    engine = create_engine(clean_curriculum)
    try:
        with Session(engine) as db:
            dry = import_mod.import_pack(db, pack, dry_run=True)
            assert dry["semesters_created"] == 8
            assert db.execute(text("SELECT count(*) FROM semesters")).scalar_one() == 0

            first = import_mod.import_pack(db, pack, dry_run=False)
            assert first["semesters_created"] == 8
            assert first["subjects_created"] == 9
            assert first["subtopics_created"] == 1
            assert first["subject_prereqs_created"] == 5

            second = import_mod.import_pack(db, pack, dry_run=False)
            assert second["semesters_created"] == 0
            assert second["subjects_created"] == 0
            assert second["subtopics_created"] == 0
            assert second["subject_prereqs_created"] == 0

            # Refuse mutating an approved non-demo version without explicit flag.
            non_demo = CurriculumVersion(
                programme_key="btech-cse",
                version_code="official-v1",
                title="Official",
                status="approved",
                is_demo=False,
            )
            db.add(non_demo)
            db.commit()
            official_pack = pack.model_copy(deep=True)
            official_pack.manifest.version_code = "official-v1"
            official_pack.manifest.is_demo = False
            with pytest.raises(ValueError, match="Refusing to mutate approved non-demo version"):
                import_mod.import_pack(db, official_pack)
            db.execute(text("DELETE FROM curriculum_versions WHERE version_code = 'official-v1'"))
            db.commit()
    finally:
        engine.dispose()

    async def _check_api() -> None:
        cfg = Settings(
            _env_file=None,
            kikiza_env="test",
            database_url=clean_curriculum,
            kikiza_cookie_secure=False,
        )
        app = create_app(cfg)
        db_session.init_engine(cfg)
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://127.0.0.1:8000"
            ) as client:
                lab = await client.get("/api/v1/subjects/cs-foundations-lab-demo")
                assert lab.status_code == 200
                lab_body = lab.json()
                assert lab_body["subject_kind"] == "lab"
                assert lab_body["prerequisites"][0]["code"] == "DEMO-101"

                bs = await client.get("/api/v1/topics/binary-search")
                assert bs.status_code == 200
                bs_body = bs.json()
                assert bs_body["topic_archetype"] == "algorithm_code"
                assert len(bs_body["subtopics"]) == 1
                assert bs_body["subtopics"][0]["slug"] == "binary-search-midpoint-bounds"

                cs = await client.get("/api/v1/subjects/cs-foundations-demo")
                assert cs.status_code == 200
                cs_topics = cs.json()["units"][0]["topics"]
                bs_summary = next(t for t in cs_topics if t["slug"] == "binary-search")
                assert bs_summary["subtopic_count"] == 1
                assert bs_summary["subtopics"][0]["slug"] == "binary-search-midpoint-bounds"

                sub = await client.get("/api/v1/topics/binary-search-midpoint-bounds")
                assert sub.status_code == 200
                assert sub.json()["parent_topic_slug"] == "binary-search"
                assert sub.json()["parent_topic_title"] == "Binary Search"
        finally:
            await db_session.dispose_engine()

    _run_async(_check_api())
    _ = uuid.uuid4()
