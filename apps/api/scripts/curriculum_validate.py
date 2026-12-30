"""Offline validator CLI for declarative YAML curriculum packs (zero DB required)."""

import argparse
from pathlib import Path

from kikiza_api.modules.curriculum.pack import load_pack, validate_pack

DEFAULT_PACK_DIR = Path(__file__).resolve().parents[3] / "curriculum" / "packs" / "demo-v1"


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate a KIKIZA YAML curriculum pack.")
    parser.add_argument("pack_dir", nargs="?", type=Path, default=DEFAULT_PACK_DIR)
    args = parser.parse_args()

    try:
        pack = load_pack(args.pack_dir)
    except Exception as exc:
        print(f"ERROR loading pack: {exc}")
        raise SystemExit(1) from exc

    errors = validate_pack(pack)
    if errors:
        print(f"INVALID curriculum pack ({len(errors)} error(s)):")
        for err in errors:
            print(f"  - {err}")
        raise SystemExit(1)

    total_subjects = sum(len(s.subjects) for s in pack.semesters)
    total_units = sum(len(subj.units) for s in pack.semesters for subj in s.subjects)
    total_topics = sum(
        len(u.topics) for s in pack.semesters for subj in s.subjects for u in subj.units
    )
    total_subtopics = sum(
        len(t.subtopics)
        for s in pack.semesters
        for subj in s.subjects
        for u in subj.units
        for t in u.topics
    )
    print(
        f"VALID: {pack.manifest.version_code} "
        f"(semesters={len(pack.semesters)}, subjects={total_subjects}, "
        f"units={total_units}, topics={total_topics}, subtopics={total_subtopics}, "
        f"is_demo={pack.manifest.is_demo})"
    )


if __name__ == "__main__":
    main()
