"""Idempotent synthetic seed for Cycle 2 coding exercise (demo only).

Creates one published Python coding exercise on ``binary-search`` with two visible
sample test cases and two hidden test cases (expected outputs never leave FastAPI).
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from kikiza_api.core.config import get_settings
from kikiza_api.db import session as db_session
from kikiza_api.modules.curriculum.models import Topic
from kikiza_api.modules.execution.models import CodingExercise, CodingTestCase
from kikiza_api.modules.practice import models as _practice_models  # noqa: F401

EXERCISE_TITLE = "Binary Search Index Finder (Demo)"
EXERCISE_PROMPT = (
    "Read a single line of space-separated ascending integers on line 1 of stdin, "
    "and a target integer on line 2. Print the 0-based index of the target if found, "
    "otherwise print -1."
)
STARTER_CODE = """\
import sys


def binary_search(nums: list[int], target: int) -> int:
    low, high = 0, len(nums) - 1
    while low <= high:
        mid = low + (high - low) // 2
        if nums[mid] == target:
            return mid
        if nums[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1


def main() -> None:
    lines = sys.stdin.read().splitlines()
    if len(lines) < 2:
        print(-1)
        return
    nums = [int(x) for x in lines[0].split()] if lines[0].strip() else []
    target = int(lines[1].strip())
    print(binary_search(nums, target))


if __name__ == "__main__":
    main()
"""

TEST_CASES = [
    ("Sample 1: middle target", "4 9 13 18 25 31 37\n18\n", "3\n", False, None),
    ("Sample 2: absent target", "4 9 13 18 25 31 37\n20\n", "-1\n", False, None),
    (
        "Hidden 1: boundary element",
        "2 5 8 12 16 23 38 56 72 91\n91\n",
        "9\n",
        True,
        "Check your loop condition: use low <= high so the last element is checked.",
    ),
    (
        "Hidden 2: empty array",
        "\n42\n",
        "-1\n",
        True,
        "Handle an empty input line without raising ValueError.",
    ),
]


async def seed() -> None:
    settings = get_settings()
    db_session.init_engine(settings)
    factory = db_session.get_session_factory()
    if factory is None:
        raise RuntimeError("Database session factory failed to initialize")

    try:
        async with factory() as s:
            topic = (
                await s.execute(select(Topic).where(Topic.slug == "binary-search").limit(1))
            ).scalar_one_or_none()
            if topic is None:
                print("Topic binary-search not found; skipping coding exercise seed.")
                return

            ex = (
                await s.execute(
                    select(CodingExercise)
                    .where(
                        CodingExercise.topic_id == topic.id,
                        CodingExercise.title == EXERCISE_TITLE,
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            if ex is None:
                ex = CodingExercise(
                    topic_id=topic.id,
                    language="python",
                    title=EXERCISE_TITLE,
                    prompt=EXERCISE_PROMPT,
                    starter_code=STARTER_CODE,
                    comparison_mode="trimmed_lines",
                    time_limit_ms=3000,
                    memory_limit_mib=128,
                    trace_step_limit=500,
                    status="published",
                    is_demo=True,
                )
                s.add(ex)
                await s.flush()

            for seq, (label, stdin_text, expected, is_hidden, hint) in enumerate(TEST_CASES):
                await s.execute(
                    pg_insert(CodingTestCase)
                    .values(
                        exercise_id=ex.id,
                        label=label,
                        stdin_text=stdin_text,
                        expected_output=expected,
                        is_hidden=is_hidden,
                        hint_on_fail=hint,
                        sequence_order=seq,
                    )
                    .on_conflict_do_nothing(constraint="uq_coding_tests_exercise_order")
                )

            await s.commit()
        print("Cycle 2 coding exercise demo data seeded cleanly.")
    finally:
        await db_session.dispose_engine()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.run(seed(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(seed())
