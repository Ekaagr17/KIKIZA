"""Unit tests for the safe, fail-closed v5 bundle validator & gated importer."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parents[1] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from v5_content_import import validate_v5_bundle  # noqa: E402


def _write_bundle(tmp_path: Path, **overrides: Any) -> Path:
    bundle: dict[str, tuple[str, list[dict[str, Any]]]] = {
        "lessons-v5.json": (
            "lessons",
            [
                {
                    "id": "demo-ls-1",
                    "unit_id": "demo-u1",
                    "origin_label": "praxis_authored",
                    "status": "CONTENT_AUTHORED",
                    "source_references": ["DEMO-101 Unit 1"],
                }
            ],
        ),
        "question-bank-v5.json": (
            "questions",
            [
                {
                    "id": "demo-q-1",
                    "options": ["A", "B"],
                    "correct_answer": "A",
                    "explanation": "A is correct.",
                }
            ],
        ),
        "assessments-v5.json": (
            "assessments",
            [{"id": "demo-a-1", "question_ids": ["demo-q-1"]}],
        ),
        "flashcards-v5.json": ("flashcards", [{"id": "demo-fc-1"}]),
        "lab-guides-v5.json": ("lab_guides", []),
    }
    for fname, items in overrides.items():
        key = bundle[fname][0]
        bundle[fname] = (key, items)
    for fname, (key, items) in bundle.items():
        (tmp_path / fname).write_text(json.dumps({key: items}), encoding="utf-8")
    return tmp_path


def test_valid_synthetic_v5_bundle_passes(tmp_path: Path) -> None:
    report = validate_v5_bundle(_write_bundle(tmp_path), mode="dry-run")
    assert report.passed is True
    assert report.total_lessons == 1
    assert report.publishable_original_items == 1
    assert report.private_provenance_records == 1
    assert report.errors == []


def test_rejects_invalid_answer_key_and_unreviewed_published_status(tmp_path: Path) -> None:
    bundle = _write_bundle(
        tmp_path,
        **{
            "lessons-v5.json": [
                {
                    "id": "ls-bad",
                    "origin_label": "praxis_authored",
                    "status": "PUBLISHED",
                }
            ],
            "question-bank-v5.json": [
                {
                    "id": "q-bad",
                    "options": ["A", "B"],
                    "correct_answer": "Z",
                    "explanation": "",
                }
            ],
        },
    )
    report = validate_v5_bundle(bundle, mode="validate-only")
    assert report.passed is False
    assert any("missing provenance" in e for e in report.errors)
    assert any("without explicit reviewed_by" in e for e in report.errors)
    assert any("correct_answer not present" in e for e in report.errors)
    assert any("missing explanation" in e for e in report.errors)


def test_rejects_duplicate_ids_and_broken_assessment_refs(tmp_path: Path) -> None:
    bundle = _write_bundle(
        tmp_path,
        **{
            "lessons-v5.json": [
                {"id": "dup", "unit_id": "u1", "origin_label": "praxis_authored"},
                {"id": "dup", "unit_id": "u2", "origin_label": "praxis_authored"},
            ],
            "assessments-v5.json": [{"id": "a1", "question_ids": ["nonexistent"]}],
        },
    )
    report = validate_v5_bundle(bundle, mode="dry-run")
    assert report.passed is False
    assert any("duplicate IDs" in e for e in report.errors)
    assert any("missing question_ids" in e for e in report.errors)
