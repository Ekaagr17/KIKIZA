"""Idempotent CLI seed for the synthetic Milestone 2A/2B demonstration lesson.

Creates ONLY clearly labelled synthetic demonstration content:
- 1 demo curriculum version (btech-cse-demo-v1, is_demo=True)
- Semesters 1-8 (Semester 1 active, Semesters 2-8 intentionally empty)
- 1 demo subject: CS Foundations (Demo)
- 1 demo unit: Searching & Iteration
- 2 polished topics: Linear Search -> Binary Search
- 5 graded MCQs in ``practice_questions`` (answer keys never placed in GET content blocks)

Never ingests or reproduces proprietary UPES handbook material.
Refuses to run when PRAXIS_ENV == "production".
"""

from datetime import UTC, datetime

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from praxis_api.core.config import get_settings
from praxis_api.modules.curriculum.models import (
    CurriculumSource,
    CurriculumSourceRef,
    CurriculumVersion,
    Semester,
    Subject,
    Topic,
    TopicContentBlock,
    TopicPrerequisite,
    Unit,
)
from praxis_api.modules.practice.models import PracticeQuestion

DEMO_VERSION_CODE = "btech-cse-demo-v1"
DEMO_PROGRAMME_KEY = "btech-cse"
DEMO_SOURCE_CODE = "PRAXIS-DEMO-SEARCH-01"


def seed_demo_data(session: Session) -> dict[str, int]:
    """Insert or update the single synthetic demo lesson idempotently."""
    now = datetime.now(UTC)
    counts = {
        "semesters": 0,
        "subjects": 0,
        "units": 0,
        "topics": 0,
        "blocks": 0,
        "questions": 0,
    }

    source = session.execute(
        select(CurriculumSource).where(CurriculumSource.document_code == DEMO_SOURCE_CODE)
    ).scalar_one_or_none()
    if source is None:
        source = CurriculumSource(
            source_type="demo_synthetic",
            title="PRAXIS Synthetic Demonstration Content (Searching Algorithms)",
            document_code=DEMO_SOURCE_CODE,
            edition_label="demo-v1",
            license_classification="demo_synthetic",
            notes=(
                "Original synthetic content created solely to demonstrate PRAXIS. "
                "Contains zero proprietary UPES academic handbook material."
            ),
        )
        session.add(source)
        session.flush()

    version = session.execute(
        select(CurriculumVersion).where(
            CurriculumVersion.programme_key == DEMO_PROGRAMME_KEY,
            CurriculumVersion.version_code == DEMO_VERSION_CODE,
        )
    ).scalar_one_or_none()
    if version is None:
        version = CurriculumVersion(
            programme_key=DEMO_PROGRAMME_KEY,
            version_code=DEMO_VERSION_CODE,
            title="B.Tech CSE — Local Demonstration Edition",
            status="approved",
            is_demo=True,
            approved_at=now,
            reviewed_by="demo-seed",
            review_note="Synthetic demonstration version; not an official university syllabus.",
        )
        session.add(version)
        session.flush()

    _ensure_source_ref(session, source=source, curriculum_version_id=version.id, section_ref="root")

    semesters: dict[int, Semester] = {}
    for sem_num in range(1, 9):
        sem = session.execute(
            select(Semester).where(
                Semester.curriculum_version_id == version.id,
                Semester.semester_number == sem_num,
            )
        ).scalar_one_or_none()
        if sem is None:
            sem = Semester(
                curriculum_version_id=version.id,
                semester_number=sem_num,
                title=f"Semester {sem_num}",
                summary=(
                    "Includes the synthetic Searching & Iteration demonstration lesson."
                    if sem_num == 1
                    else "Reserved — no demonstration content loaded for this semester yet."
                ),
                sequence_order=sem_num - 1,
            )
            session.add(sem)
            session.flush()
            counts["semesters"] += 1
        semesters[sem_num] = sem

    sem1 = semesters[1]
    subject = session.execute(
        select(Subject).where(
            Subject.semester_id == sem1.id,
            Subject.slug == "cs-foundations-demo",
        )
    ).scalar_one_or_none()
    if subject is None:
        subject = Subject(
            semester_id=sem1.id,
            code="DEMO-101",
            slug="cs-foundations-demo",
            title="CS Foundations (Demo)",
            summary=(
                "Synthetic demonstration subject showcasing how PRAXIS pairs clear theory, "
                "interactive algorithm visualizations, prediction prompts, and practice checks."
            ),
            credits=None,
            category="demonstration",
            sequence_order=0,
            status="approved",
            is_demo=True,
        )
        session.add(subject)
        session.flush()
        counts["subjects"] += 1
    _ensure_source_ref(session, source=source, subject_id=subject.id, section_ref="subject-1")

    unit = session.execute(
        select(Unit).where(Unit.subject_id == subject.id, Unit.unit_number == 1)
    ).scalar_one_or_none()
    if unit is None:
        unit = Unit(
            subject_id=subject.id,
            unit_number=1,
            title="Searching & Iteration",
            summary="Compare brute-force scanning with logarithmic divide-and-conquer search.",
            sequence_order=0,
            estimated_hours=2.0,
            status="approved",
            is_demo=True,
        )
        session.add(unit)
        session.flush()
        counts["units"] += 1
    _ensure_source_ref(session, source=source, unit_id=unit.id, section_ref="unit-1")

    linear = _ensure_topic(
        session,
        unit=unit,
        slug="linear-search",
        title="Linear Search",
        summary="Scan elements sequentially from left to right until the target is found.",
        sequence_order=0,
        estimated_minutes=12,
        difficulty="introductory",
        canonical_key="algo.search.linear",
        counts=counts,
    )
    _ensure_source_ref(session, source=source, topic_id=linear.id, section_ref="topic-1.1")

    binary = _ensure_topic(
        session,
        unit=unit,
        slug="binary-search",
        title="Binary Search",
        summary=(
            "Halve a sorted search interval on every comparison to locate a target in "
            "logarithmic time."
        ),
        sequence_order=1,
        estimated_minutes=20,
        difficulty="foundational",
        canonical_key="algo.search.binary",
        counts=counts,
    )
    _ensure_source_ref(session, source=source, topic_id=binary.id, section_ref="topic-1.2")

    prereq = session.execute(
        select(TopicPrerequisite).where(
            TopicPrerequisite.topic_id == binary.id,
            TopicPrerequisite.prerequisite_topic_id == linear.id,
        )
    ).scalar_one_or_none()
    if prereq is None:
        session.add(
            TopicPrerequisite(
                topic_id=binary.id,
                prerequisite_topic_id=linear.id,
                relation_type="required",
            )
        )

    for block_spec in _linear_search_blocks():
        if _ensure_block(session, linear, block_spec):
            counts["blocks"] += 1

    for block_spec in _binary_search_blocks():
        if _ensure_block(session, binary, block_spec):
            counts["blocks"] += 1

    # Scrub any legacy answer keys left inside practice content blocks from earlier 2A seeds.
    _scrub_legacy_practice_block_answers(session, [linear.id, binary.id])

    for q_spec in _linear_search_questions():
        if _ensure_question(session, linear, q_spec):
            counts["questions"] += 1

    for q_spec in _binary_search_questions():
        if _ensure_question(session, binary, q_spec):
            counts["questions"] += 1

    session.commit()
    return counts


def _scrub_legacy_practice_block_answers(session: Session, topic_ids: list[object]) -> None:
    blocks = (
        session.execute(
            select(TopicContentBlock).where(
                TopicContentBlock.topic_id.in_(topic_ids),
                TopicContentBlock.pillar == "practice",
            )
        )
        .scalars()
        .all()
    )
    for block in blocks:
        if any(
            k in block.payload_json for k in ("correctIndex", "correct_option_index", "explanation")
        ):
            cleaned = {
                k: v
                for k, v in block.payload_json.items()
                if k not in ("correctIndex", "correct_option_index", "explanation")
            }
            block.payload_json = cleaned


def _ensure_source_ref(
    session: Session,
    *,
    source: CurriculumSource,
    curriculum_version_id: object = None,
    subject_id: object = None,
    unit_id: object = None,
    topic_id: object = None,
    section_ref: str,
) -> None:
    stmt = select(CurriculumSourceRef).where(
        CurriculumSourceRef.source_id == source.id,
        CurriculumSourceRef.section_ref == section_ref,
    )
    existing = session.execute(stmt).scalar_one_or_none()
    if existing is None:
        session.add(
            CurriculumSourceRef(
                source_id=source.id,
                curriculum_version_id=curriculum_version_id,
                subject_id=subject_id,
                unit_id=unit_id,
                topic_id=topic_id,
                section_ref=section_ref,
                import_method="seed_demo",
                verification_status="verified",
                reviewed_by="demo-seed",
                reviewed_at=datetime.now(UTC),
                notes="Synthetic demonstration provenance record.",
            )
        )


def _ensure_topic(
    session: Session,
    *,
    unit: Unit,
    slug: str,
    title: str,
    summary: str,
    sequence_order: int,
    estimated_minutes: int,
    difficulty: str,
    canonical_key: str,
    counts: dict[str, int],
) -> Topic:
    topic = session.execute(
        select(Topic).where(Topic.unit_id == unit.id, Topic.slug == slug)
    ).scalar_one_or_none()
    if topic is None:
        topic = Topic(
            unit_id=unit.id,
            slug=slug,
            title=title,
            summary=summary,
            sequence_order=sequence_order,
            estimated_minutes=estimated_minutes,
            difficulty=difficulty,
            canonical_key=canonical_key,
            status="approved",
            is_demo=True,
        )
        session.add(topic)
        session.flush()
        counts["topics"] += 1
    return topic


def _ensure_block(session: Session, topic: Topic, spec: dict[str, object]) -> bool:
    existing = session.execute(
        select(TopicContentBlock).where(
            TopicContentBlock.topic_id == topic.id,
            TopicContentBlock.pillar == spec["pillar"],
            TopicContentBlock.sequence_order == spec["sequence_order"],
        )
    ).scalar_one_or_none()
    if existing is not None:
        return False
    raw_payload = spec.get("payload_json")
    payload = dict(raw_payload) if isinstance(raw_payload, dict) else {}
    session.add(
        TopicContentBlock(
            topic_id=topic.id,
            pillar=str(spec["pillar"]),
            content_kind=str(spec["content_kind"]),
            title=str(spec["title"]),
            body_markdown=str(spec["body_markdown"]) if spec.get("body_markdown") else None,
            payload_json=payload,
            sequence_order=int(str(spec["sequence_order"])),
            origin_kind="demo",
            status="published",
        )
    )
    return True


def _ensure_question(session: Session, topic: Topic, spec: dict[str, object]) -> bool:
    existing = session.execute(
        select(PracticeQuestion).where(
            PracticeQuestion.topic_id == topic.id,
            PracticeQuestion.code == spec["code"],
        )
    ).scalar_one_or_none()
    if existing is not None:
        return False
    options = spec["options"]
    assert isinstance(options, list)
    session.add(
        PracticeQuestion(
            topic_id=topic.id,
            code=str(spec["code"]),
            question_type="mcq",
            prompt=str(spec["prompt"]),
            options_json=[str(item) for item in options],
            correct_option_index=int(str(spec["correct_option_index"])),
            explanation=str(spec["explanation"]),
            difficulty=str(spec["difficulty"]),
            sequence_order=int(str(spec["sequence_order"])),
            origin_kind="demo",
            status="published",
            is_demo=True,
        )
    )
    return True


def _linear_search_blocks() -> list[dict[str, object]]:
    return [
        {
            "pillar": "learn",
            "content_kind": "explanation",
            "title": "Checking one element at a time",
            "sequence_order": 0,
            "body_markdown": (
                "Linear Search starts at index 0 and checks every element sequentially until "
                "it either finds the target or runs out of elements.\n\n"
                "It works on **any** array — sorted or unsorted — because it makes no "
                "assumption about order."
            ),
            "payload_json": {},
        },
        {
            "pillar": "learn",
            "content_kind": "math",
            "title": "Time and space complexity",
            "sequence_order": 1,
            "body_markdown": (
                "- **Best case:** `O(1)` when the target sits at index `0`.\n"
                "- **Worst case:** `O(n)` when the target is at the end or absent.\n"
                "- **Auxiliary space:** `O(1)` — only a single index variable is tracked."
            ),
            "payload_json": {},
        },
        {
            "pillar": "visualize",
            "content_kind": "simulation_ref",
            "title": "Interactive Linear Search tape",
            "sequence_order": 0,
            "body_markdown": "Edit the array or target, then step through every index comparison.",
            "payload_json": {
                "algorithm": "linear-search",
                "defaultArray": [14, 7, 29, 3, 18, 42, 11],
                "defaultTarget": 18,
            },
        },
    ]


def _binary_search_blocks() -> list[dict[str, object]]:
    return [
        {
            "pillar": "learn",
            "content_kind": "explanation",
            "title": "The core idea: halve the remaining space",
            "sequence_order": 0,
            "body_markdown": (
                "Binary Search maintains a **closed search window** `[low, high]` that is "
                "guaranteed to contain the target if it exists in the sorted array.\n\n"
                "On every step, check the midpoint `mid = low + floor((high - low) / 2)`. "
                "Because the array is sorted, comparing `arr[mid]` with `target` safely "
                "eliminates half of the remaining candidates."
            ),
            "payload_json": {},
        },
        {
            "pillar": "learn",
            "content_kind": "analogy",
            "title": "The loop invariant",
            "sequence_order": 1,
            "body_markdown": (
                "Think of opening a paper dictionary near the middle. If the word you want "
                "comes alphabetically *after* the open page, every earlier page is ruled out "
                "forever.\n\n"
                "**Invariant:** Before every iteration, if `target` exists in `arr`, then "
                "`low <= index(target) <= high`. When `low > high`, the window is empty and "
                "the target cannot exist."
            ),
            "payload_json": {},
        },
        {
            "pillar": "learn",
            "content_kind": "math",
            "title": "Why the runtime is O(log n)",
            "sequence_order": 2,
            "body_markdown": (
                "Each comparison shrinks the window from `n` elements to at most `n / 2`. "
                "After `k` steps, at most `n / 2^k` candidates remain. Solving `n / 2^k < 1` "
                "gives `k > log2(n)` — so even **1,000,000** sorted items take at most **20** "
                "comparisons.\n\n"
                "- **Precondition:** The input array must be sorted in ascending order.\n"
                "- **Midpoint formula:** Use `low + floor((high - low) / 2)` to avoid integer "
                "overflow in fixed-width languages such as C or C++."
            ),
            "payload_json": {},
        },
        {
            "pillar": "visualize",
            "content_kind": "simulation_ref",
            "title": "Interactive Binary Search explorer",
            "sequence_order": 0,
            "body_markdown": (
                "Modify the sorted array or target value, step forward and backward, and watch "
                "low, mid, high, and eliminated regions update together."
            ),
            "payload_json": {
                "algorithm": "binary-search",
                "defaultArray": [4, 9, 13, 18, 25, 31, 37, 44, 52, 60],
                "defaultTarget": 37,
            },
        },
        {
            "pillar": "experiment",
            "content_kind": "what_if_scenario",
            "title": "Predict the next midpoint & compare growth",
            "sequence_order": 0,
            "body_markdown": (
                "Before revealing the next step, predict which half Binary Search discards. "
                "Then compare worst-case comparisons between Linear and Binary Search as `n` grows."
            ),
            "payload_json": {
                "array": [4, 9, 13, 18, 25, 31, 37, 44, 52, 60],
                "target": 18,
                "comparisonSizes": [8, 32, 128, 1024, 1000000],
            },
        },
    ]


def _linear_search_questions() -> list[dict[str, object]]:
    return [
        {
            "code": "ls-q1",
            "sequence_order": 0,
            "difficulty": "introductory",
            "prompt": "Why can Linear Search find values in an unsorted array?",
            "options": [
                "It divides the array in half on every step.",
                "It inspects elements one by one without relying on ordering.",
                "It sorts the array in place first.",
            ],
            "correct_option_index": 1,
            "explanation": (
                "Linear Search makes zero ordering assumptions, so it checks every index "
                "until it matches or exhausts the array."
            ),
        },
        {
            "code": "ls-q2",
            "sequence_order": 1,
            "difficulty": "introductory",
            "prompt": (
                "How many comparisons does Linear Search perform if a target is absent "
                "from an array of 8 elements?"
            ),
            "options": ["3", "4", "8"],
            "correct_option_index": 2,
            "explanation": (
                "Every element must be inspected before concluding the target is not present."
            ),
        },
    ]


def _binary_search_questions() -> list[dict[str, object]]:
    return [
        {
            "code": "bs-q1",
            "sequence_order": 0,
            "difficulty": "foundational",
            "prompt": "If arr[mid] is greater than target, how should the window update?",
            "options": [
                "Set low = mid + 1",
                "Set high = mid - 1",
                "Set high = mid + 1",
            ],
            "correct_option_index": 1,
            "explanation": (
                "Since the array is sorted ascending, every element at index >= mid is "
                "greater than target, so the next window is [low, mid - 1]."
            ),
        },
        {
            "code": "bs-q2",
            "sequence_order": 1,
            "difficulty": "foundational",
            "prompt": "What happens if Binary Search runs on an unsorted array?",
            "options": [
                "It still guarantees the right answer in O(log n).",
                "It may discard the half that actually contains the target.",
                "It automatically falls back to Linear Search.",
            ],
            "correct_option_index": 1,
            "explanation": (
                "Eliminating half the window is only valid when ordering guarantees all "
                "smaller values lie left of mid and all larger values lie right of mid."
            ),
        },
        {
            "code": "bs-q3",
            "sequence_order": 2,
            "difficulty": "foundational",
            "prompt": "When does Binary Search stop and conclude the target is absent?",
            "options": [
                "When low == high",
                "When low > high",
                "When mid == 0",
            ],
            "correct_option_index": 1,
            "explanation": (
                "When low == high, one unchecked element remains. Only after low crosses "
                "past high (low > high) is the search window empty."
            ),
        },
    ]


def main() -> None:
    settings = get_settings()
    if settings.praxis_env == "production":
        raise SystemExit("Refusing to seed demo curriculum data in production environment.")
    if not settings.database_url:
        raise SystemExit("DATABASE_URL must be set to seed demonstration data.")

    engine = create_engine(settings.database_url)
    try:
        with Session(engine) as session:
            counts = seed_demo_data(session)
            print(f"Demo seed complete (newly created): {counts}")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
