"""Idempotent, isolated synthetic E2E fixture for KIKIZA v6.2 learning tests.

Creates ONLY synthetic educational content under a dedicated subject (``V62-LAB`` /
``v62-lab-demo``) in Semester 1 of ``btech-cse-demo-v1`` so Playwright tests in
``apps/web/e2e/v6-2-learning.spec.ts`` run deterministically from a clean database:
- KaTeX inline and display math block (``learn`` pillar)
- 3 Mermaid diagram specs (``visualize`` pillar): valid flowchart, malformed syntax
  fallback, and disallowed active content (``<script>``) rejection check
- 2 graded practice questions: ``v62-ms`` (multi-select) and ``v62-num`` (numerical
  with tolerance)

Zero dependencies on local v5/v5.2 derived artifacts or proprietary curriculum sources.
Does NOT alter ``seed_demo.py`` subjects or normal demo curriculum entries.
Refuses to run when ``KIKIZA_ENV == "production"``.

Usage:
    uv run python scripts/seed_v62_e2e_fixture.py
    uv run python scripts/seed_v62_e2e_fixture.py --cleanup
"""

from __future__ import annotations

import argparse
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from kikiza_api.core.config import get_settings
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
from kikiza_api.modules.practice.models import PracticeQuestion

DEMO_PROGRAMME_KEY = "btech-cse"
DEMO_VERSION_CODE = "btech-cse-demo-v1"
FIXTURE_SOURCE_CODE = "KIKIZA-E2E-V62-01"
FIXTURE_SUBJECT_CODE = "V62-LAB"
FIXTURE_SUBJECT_SLUG = "v62-lab-demo"
FIXTURE_SUBJECT_SEQUENCE_ORDER = 99
FIXTURE_TOPIC_SLUG = "v62-interactive-lab"


def _ensure_source_ref(
    session: Session,
    *,
    source: CurriculumSource,
    section_ref: str,
    subject_id: object = None,
    unit_id: object = None,
    topic_id: object = None,
) -> None:
    existing = session.execute(
        select(CurriculumSourceRef).where(
            CurriculumSourceRef.source_id == source.id,
            CurriculumSourceRef.section_ref == section_ref,
        )
    ).scalar_one_or_none()
    if existing is None:
        session.add(
            CurriculumSourceRef(
                source_id=source.id,
                subject_id=subject_id,
                unit_id=unit_id,
                topic_id=topic_id,
                section_ref=section_ref,
                import_method="seed_demo",
                verification_status="verified",
                reviewed_by="v62-e2e-fixture",
                reviewed_at=datetime.now(UTC),
                notes="Synthetic E2E fixture provenance record (no proprietary content).",
            )
        )


def _content_blocks() -> list[dict[str, object]]:
    return [
        {
            "pillar": "learn",
            "content_kind": "math",
            "title": "Inline and display math rendering",
            "sequence_order": 0,
            "body_markdown": (
                "Balanced comparison sorts guarantee worst-case time complexity of "
                "$O(n \\log n)$ across all input permutations.\n\n"
                "The triangular sum identity evaluates cleanly in display mode:\n\n"
                "$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$"
            ),
            "payload_json": {},
        },
        {
            "pillar": "visualize",
            "content_kind": "diagram_spec",
            "title": "Valid flowchart diagram",
            "sequence_order": 0,
            "body_markdown": "Safe Mermaid flowchart verifying sanitized SVG rendering and zoom.",
            "payload_json": {
                "code": (
                    "flowchart TD\n  A[Start] --> B[Compare midpoint]\n  B --> C[Return result]"
                )
            },
        },
        {
            "pillar": "visualize",
            "content_kind": "diagram_spec",
            "title": "Malformed diagram fallback",
            "sequence_order": 1,
            "body_markdown": "Intentionally invalid syntax to verify safe fallback rendering.",
            "payload_json": {"code": "flowchart TD\n  A --> --> [Broken"},
        },
        {
            "pillar": "visualize",
            "content_kind": "diagram_spec",
            "title": "Blocked active-content diagram",
            "sequence_order": 2,
            "body_markdown": "Intentionally unsafe source to verify active-content rejection.",
            "payload_json": {"code": "flowchart TD\n  A[Safe] --> B[<script>alert(1)</script>]"},
        },
    ]


def _practice_questions() -> list[dict[str, object]]:
    return [
        {
            "code": "v62-ms",
            "question_type": "multi_select",
            "sequence_order": 0,
            "marks": 2,
            "difficulty": "foundational",
            "prompt": (
                "Which of these sorting algorithms guarantee $O(n \\log n)$ worst-case "
                "time complexity?"
            ),
            "options_json": ["Merge Sort", "Quick Sort", "Heap Sort", "Bubble Sort"],
            "correct_option_index": 0,
            "correct_indices_json": [0, 2],
            "tolerance": None,
            "explanation": (
                "Merge Sort and Heap Sort guarantee $O(n \\log n)$ worst-case time; "
                "Quick Sort can degrade to $O(n^2)$ on adversarial pivots."
            ),
        },
        {
            "code": "v62-num",
            "question_type": "numerical",
            "sequence_order": 1,
            "marks": 2,
            "difficulty": "foundational",
            "prompt": "Compute $-2.5 \\times 1.5$ (accepted tolerance $\\pm 0.01$).",
            "options_json": ["-3.75", "3.75"],
            "correct_option_index": 0,
            "correct_indices_json": None,
            "tolerance": Decimal("0.010000"),
            "explanation": "Multiplying -2.5 * 1.5 = -3.75 exactly.",
        },
    ]


def seed_v62_e2e_fixture(session: Session) -> dict[str, int]:
    """Insert the synthetic v6.2 E2E fixture idempotently (returns newly created counts)."""
    counts = {
        "subjects": 0,
        "units": 0,
        "topics": 0,
        "blocks": 0,
        "questions": 0,
    }

    version = session.execute(
        select(CurriculumVersion).where(
            CurriculumVersion.programme_key == DEMO_PROGRAMME_KEY,
            CurriculumVersion.version_code == DEMO_VERSION_CODE,
        )
    ).scalar_one_or_none()
    if version is None:
        raise RuntimeError(
            f"Prerequisite curriculum version '{DEMO_VERSION_CODE}' not found. "
            "Run scripts/seed_demo.py before scripts/seed_v62_e2e_fixture.py."
        )

    sem1 = session.execute(
        select(Semester).where(
            Semester.curriculum_version_id == version.id,
            Semester.semester_number == 1,
        )
    ).scalar_one_or_none()
    if sem1 is None:
        raise RuntimeError("Semester 1 not found under demo curriculum version.")

    source = session.execute(
        select(CurriculumSource).where(CurriculumSource.document_code == FIXTURE_SOURCE_CODE)
    ).scalar_one_or_none()
    if source is None:
        source = CurriculumSource(
            source_type="demo_synthetic",
            title="KIKIZA Synthetic E2E Fixture (v6.2 Rendering & Grading Lab)",
            document_code=FIXTURE_SOURCE_CODE,
            edition_label="e2e-v6.2",
            license_classification="demo_synthetic",
            notes=(
                "Deterministic synthetic test fixture for Playwright E2E coverage of KaTeX, "
                "Mermaid safety/fallbacks, multi-select, and numerical tolerance grading."
            ),
        )
        session.add(source)
        session.flush()

    subject = session.execute(
        select(Subject).where(
            Subject.semester_id == sem1.id,
            Subject.slug == FIXTURE_SUBJECT_SLUG,
        )
    ).scalar_one_or_none()
    if subject is None:
        subject = Subject(
            semester_id=sem1.id,
            code=FIXTURE_SUBJECT_CODE,
            slug=FIXTURE_SUBJECT_SLUG,
            title="Interactive Rendering Lab (Demo)",
            summary=(
                "Isolated synthetic fixture exercising KaTeX math, Mermaid diagram safety, "
                "multi-select checkboxes, and numerical tolerance grading."
            ),
            credits=None,
            category="demonstration",
            subject_kind="core",
            sequence_order=FIXTURE_SUBJECT_SEQUENCE_ORDER,
            status="approved",
            is_demo=True,
        )
        session.add(subject)
        session.flush()
        counts["subjects"] += 1
    _ensure_source_ref(session, source=source, subject_id=subject.id, section_ref="v62-subject")

    unit = session.execute(
        select(Unit).where(Unit.subject_id == subject.id, Unit.unit_number == 1)
    ).scalar_one_or_none()
    if unit is None:
        unit = Unit(
            subject_id=subject.id,
            unit_number=1,
            title="Interactive Rendering & Question Types",
            summary="Synthetic verification unit for math, diagrams, and rich practice items.",
            sequence_order=0,
            estimated_hours=1.0,
            status="approved",
            is_demo=True,
        )
        session.add(unit)
        session.flush()
        counts["units"] += 1
    _ensure_source_ref(session, source=source, unit_id=unit.id, section_ref="v62-unit-1")

    topic = session.execute(
        select(Topic).where(Topic.unit_id == unit.id, Topic.slug == FIXTURE_TOPIC_SLUG)
    ).scalar_one_or_none()
    if topic is None:
        topic = Topic(
            unit_id=unit.id,
            slug=FIXTURE_TOPIC_SLUG,
            title="Interactive Rendering & Grading Lab",
            summary=(
                "Synthetic topic covering KaTeX formulas, Mermaid diagram safety, "
                "multi-select questions, and numerical tolerance checks."
            ),
            sequence_order=0,
            estimated_minutes=15,
            difficulty="foundational",
            topic_archetype="algorithm_code",
            canonical_key="demo.e2e.v62_interactive_lab",
            status="approved",
            is_demo=True,
        )
        session.add(topic)
        session.flush()
        counts["topics"] += 1
    _ensure_source_ref(session, source=source, topic_id=topic.id, section_ref="v62-topic-1")

    for spec in _content_blocks():
        existing_block = session.execute(
            select(TopicContentBlock).where(
                TopicContentBlock.topic_id == topic.id,
                TopicContentBlock.pillar == spec["pillar"],
                TopicContentBlock.sequence_order == spec["sequence_order"],
            )
        ).scalar_one_or_none()
        if existing_block is None:
            raw_payload = spec["payload_json"]
            payload = dict(raw_payload) if isinstance(raw_payload, dict) else {}
            session.add(
                TopicContentBlock(
                    topic_id=topic.id,
                    pillar=str(spec["pillar"]),
                    content_kind=str(spec["content_kind"]),
                    title=str(spec["title"]),
                    body_markdown=str(spec["body_markdown"]),
                    payload_json=payload,
                    sequence_order=int(str(spec["sequence_order"])),
                    origin_kind="demo",
                    status="published",
                )
            )
            counts["blocks"] += 1

    for q_spec in _practice_questions():
        existing_q = session.execute(
            select(PracticeQuestion).where(
                PracticeQuestion.topic_id == topic.id,
                PracticeQuestion.code == q_spec["code"],
            )
        ).scalar_one_or_none()
        if existing_q is None:
            options = q_spec["options_json"]
            assert isinstance(options, list)
            raw_indices = q_spec["correct_indices_json"]
            correct_indices = (
                [int(i) for i in raw_indices] if isinstance(raw_indices, list) else None
            )
            raw_tol = q_spec["tolerance"]
            tolerance = raw_tol if isinstance(raw_tol, Decimal) else None
            session.add(
                PracticeQuestion(
                    topic_id=topic.id,
                    code=str(q_spec["code"]),
                    question_type=str(q_spec["question_type"]),
                    prompt=str(q_spec["prompt"]),
                    options_json=[str(item) for item in options],
                    correct_option_index=int(str(q_spec["correct_option_index"])),
                    correct_indices_json=correct_indices,
                    tolerance=tolerance,
                    marks=int(str(q_spec["marks"])),
                    explanation=str(q_spec["explanation"]),
                    difficulty=str(q_spec["difficulty"]),
                    sequence_order=int(str(q_spec["sequence_order"])),
                    origin_kind="demo",
                    status="published",
                    is_demo=True,
                )
            )
            counts["questions"] += 1

    session.commit()
    return counts


def cleanup_v62_e2e_fixture(session: Session) -> dict[str, int]:
    """Remove only the isolated v6.2 E2E fixture subject and its provenance source."""
    subject = session.execute(
        select(Subject).where(
            Subject.slug == FIXTURE_SUBJECT_SLUG,
            Subject.code == FIXTURE_SUBJECT_CODE,
            Subject.is_demo.is_(True),
        )
    ).scalar_one_or_none()
    subjects_deleted = 0
    if subject is not None:
        session.delete(subject)
        subjects_deleted = 1

    source = session.execute(
        select(CurriculumSource).where(CurriculumSource.document_code == FIXTURE_SOURCE_CODE)
    ).scalar_one_or_none()
    sources_deleted = 0
    if source is not None:
        session.delete(source)
        sources_deleted = 1

    session.commit()
    return {"subjects_deleted": subjects_deleted, "sources_deleted": sources_deleted}


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed or remove the isolated synthetic v6.2 Playwright E2E fixture."
    )
    parser.add_argument(
        "--cleanup",
        action="store_true",
        help="Remove only the isolated v62-lab-demo fixture subject and source record.",
    )
    args = parser.parse_args()

    settings = get_settings()
    if settings.kikiza_env == "production":
        raise SystemExit("Refusing to run E2E fixture script in production environment.")
    if not settings.database_url:
        raise SystemExit("DATABASE_URL must be set to manage the v6.2 E2E fixture.")

    engine = create_engine(settings.database_url)
    try:
        with Session(engine) as session:
            if args.cleanup:
                result = cleanup_v62_e2e_fixture(session)
                print(f"v6.2 E2E fixture cleanup complete: {result}")
            else:
                counts = seed_v62_e2e_fixture(session)
                print(f"v6.2 E2E fixture seed complete (newly created): {counts}")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
