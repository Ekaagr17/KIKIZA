"""Completeness and pillar-coverage report CLI for KIKIZA curriculum packs."""

import argparse
from pathlib import Path

from kikiza_api.modules.curriculum.pack import (
    ARCHETYPE_REQUIRED_PILLARS,
    LoadedPack,
    load_pack,
    validate_pack,
)

DEFAULT_PACK_DIR = Path(__file__).resolve().parents[3] / "curriculum" / "packs" / "demo-v1"


def build_report(pack: LoadedPack) -> tuple[list[str], int]:
    """Return formatted report lines and count of topics missing archetype-required pillars."""
    lines: list[str] = [
        f"Curriculum Pack Report: {pack.manifest.version_code} (is_demo={pack.manifest.is_demo})",
        "-" * 72,
    ]
    missing_count = 0

    for sem in sorted(pack.semesters, key=lambda s: s.sequence_order):
        subj_count = len(sem.subjects)
        unit_count = sum(len(s.units) for s in sem.subjects)
        topic_count = sum(len(u.topics) for s in sem.subjects for u in s.units)
        subtopic_count = sum(
            len(t.subtopics) for s in sem.subjects for u in s.units for t in u.topics
        )
        lines.append(
            f"Semester {sem.semester_number}: "
            f"{subj_count} subject(s), {unit_count} unit(s), "
            f"{topic_count} topic(s), {subtopic_count} subtopic(s)"
        )
        for subj in sem.subjects:
            lines.append(f"  - [{subj.subject_kind}] {subj.code}: {subj.title}")
            for unit in subj.units:
                for topic in unit.topics:
                    present_pillars = {
                        blk.pillar for blk in topic.content_blocks if blk.status == "published"
                    }
                    if any(q.status == "published" for q in topic.questions):
                        present_pillars.add("practice")
                    required = ARCHETYPE_REQUIRED_PILLARS[topic.topic_archetype]
                    missing = sorted(required - present_pillars)
                    if missing:
                        missing_count += 1
                        lines.append(
                            f"      * {topic.slug} ({topic.topic_archetype}): missing {missing}"
                        )
                    else:
                        lines.append(f"      * {topic.slug} ({topic.topic_archetype}): complete")
    lines.append("-" * 72)
    lines.append(f"Topics missing archetype-required pillars: {missing_count}")
    return lines, missing_count


def main() -> None:
    parser = argparse.ArgumentParser(description="Report completeness of a curriculum YAML pack.")
    parser.add_argument("pack_dir", nargs="?", type=Path, default=DEFAULT_PACK_DIR)
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit non-zero if validation fails or any topic misses required pillars.",
    )
    args = parser.parse_args()

    pack = load_pack(args.pack_dir)
    errors = validate_pack(pack)
    if errors:
        print(f"VALIDATION ERRORS ({len(errors)}):")
        for err in errors:
            print(f"  - {err}")
        raise SystemExit(1)

    lines, missing_count = build_report(pack)
    for line in lines:
        print(line)
    if args.strict and missing_count > 0:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
