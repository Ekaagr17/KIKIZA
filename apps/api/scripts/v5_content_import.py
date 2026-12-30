"""Safe, fail-closed, dry-run-first validator & importer scaffold for KIKIZA v5 content packs.

Design rules:
- Defaults to ``--dry-run`` unless ``--apply`` is passed explicitly.
- Refuses to apply non-demo content unless ``--approve-publication`` is passed explicitly
  (prevents accidental ingestion or publication of restricted institutional metadata).
- Enforces schema integrity, provenance presence, duplicate ID detection, and explicit
  separation between private ``source_*`` provenance metadata and publishable original prose.
- Never modifies existing user progress or deletes database records.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class V5ImportReport:
    mode: str
    total_lessons: int = 0
    total_questions: int = 0
    total_assessments: int = 0
    total_flashcards: int = 0
    total_lab_guides: int = 0
    publishable_original_items: int = 0
    private_provenance_records: int = 0
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return len(self.errors) == 0


def _load_json_list(path: Path, key: str) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    items = data.get(key)
    if not isinstance(items, list):
        raise ValueError(f"{path.name} missing list key '{key}'")
    return [x for x in items if isinstance(x, dict)]


def validate_v5_bundle(
    bundle_dir: Path, *, mode: str = "dry-run", version_tag: str = "v5"
) -> V5ImportReport:
    """Validate a v5/v5.2 content bundle directory without touching any database."""
    report = V5ImportReport(mode=mode)
    lessons = _load_json_list(bundle_dir / f"lessons-{version_tag}.json", "lessons")
    questions = _load_json_list(bundle_dir / f"question-bank-{version_tag}.json", "questions")
    assessments = _load_json_list(bundle_dir / f"assessments-{version_tag}.json", "assessments")
    flashcards = _load_json_list(bundle_dir / f"flashcards-{version_tag}.json", "flashcards")
    lab_guides = _load_json_list(bundle_dir / f"lab-guides-{version_tag}.json", "lab_guides")

    report.total_lessons = len(lessons)
    report.total_questions = len(questions)
    report.total_assessments = len(assessments)
    report.total_flashcards = len(flashcards)
    report.total_lab_guides = len(lab_guides)

    # Duplicate ID checks
    for label, rows, id_keys in (
        ("lessons", lessons, ("id", "lesson_id")),
        ("questions", questions, ("id", "question_id")),
        ("assessments", assessments, ("id", "assessment_id")),
        ("flashcards", flashcards, ("id", "flashcard_id")),
    ):
        ids = [str(next((r[k] for k in id_keys if r.get(k)), "")) for r in rows]
        missing = sum(1 for x in ids if not x)
        if missing:
            report.errors.append(f"{label}: {missing} record(s) missing stable ID")
        dups = [k for k, v in Counter(ids).items() if k and v > 1]
        if dups:
            report.errors.append(f"{label}: duplicate IDs detected: {dups[:5]}")

    # Provenance & publication-safety checks
    for ls in lessons:
        lid = str(ls.get("id") or ls.get("lesson_id") or "<unknown>")
        if ls.get("origin_label") == "kikiza_authored":
            report.publishable_original_items += 1
        is_special = ls.get("record_type") in ("project_workspace", "exploratory_slot")
        if (
            ls.get("source_references")
            or ls.get("source_page")
            or ls.get("unit_id")
            or (is_special and ls.get("subject_id"))
        ):
            report.private_provenance_records += 1
        else:
            report.errors.append(f"lesson {lid}: missing provenance metadata")
        if ls.get("status") in ("PUBLISHED", "CONTENT_REVIEWED") and not ls.get("reviewed_by"):
            report.errors.append(
                f"lesson {lid}: status={ls.get('status')} without explicit reviewed_by"
            )

    # Question answer-key checks
    q_ids: set[str] = set()
    for q in questions:
        qid = str(q.get("id") or q.get("question_id") or "<unknown>")
        q_ids.add(qid)
        opts = q.get("options")
        ans = q.get("correct_answer")
        if not isinstance(opts, list) or not opts:
            report.errors.append(f"question {qid}: empty options list")
            continue
        if isinstance(ans, str) and ans not in opts:
            report.errors.append(f"question {qid}: correct_answer not present in options")
        elif isinstance(ans, list) and (not ans or not all(a in opts for a in ans)):
            report.errors.append(f"question {qid}: multi_select answer invalid")
        if not str(q.get("explanation") or "").strip():
            report.errors.append(f"question {qid}: missing explanation")

    # Assessment reference integrity
    for a in assessments:
        aid = str(a.get("id") or a.get("assessment_id") or "<unknown>")
        bad = [qid for qid in a.get("question_ids", []) if qid not in q_ids]
        if bad:
            report.errors.append(f"assessment {aid}: missing question_ids {bad[:5]}")

    if mode == "apply":
        report.warnings.append(
            "Database write path intentionally gated behind owner-approved schema/publication "
            "sign-off; no rows written."
        )
    return report


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Safe dry-run validator & gated importer scaffold for KIKIZA v5 bundles."
    )
    parser.add_argument("bundle_dir", type=Path, help="Path to local v5 bundle directory.")
    parser.add_argument("--validate-only", action="store_true", help="Run validation only.")
    parser.add_argument(
        "--dry-run", action="store_true", help="Validate and simulate import (default)."
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Request database apply (blocked unless --approve-publication is also provided).",
    )
    parser.add_argument(
        "--approve-publication",
        action="store_true",
        help="Explicit attestation that institutional publication permission is confirmed.",
    )
    parser.add_argument(
        "--version-tag",
        default="v5",
        help="Bundle filename version suffix (e.g. v5 or v5.2).",
    )
    args = parser.parse_args()

    if args.apply and not args.approve_publication:
        raise SystemExit(
            "REFUSED: --apply requires explicit --approve-publication confirmation to prevent "
            "accidental publication of restricted institutional metadata."
        )

    mode = "validate-only" if args.validate_only else ("apply" if args.apply else "dry-run")
    report = validate_v5_bundle(args.bundle_dir, mode=mode, version_tag=args.version_tag)
    print(
        json.dumps(
            {
                "mode": report.mode,
                "passed": report.passed,
                "total_lessons": report.total_lessons,
                "total_questions": report.total_questions,
                "total_assessments": report.total_assessments,
                "total_flashcards": report.total_flashcards,
                "total_lab_guides": report.total_lab_guides,
                "publishable_original_items": report.publishable_original_items,
                "private_provenance_records": report.private_provenance_records,
                "errors": report.errors,
                "warnings": report.warnings,
            },
            indent=2,
        )
    )
    return 0 if report.passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
