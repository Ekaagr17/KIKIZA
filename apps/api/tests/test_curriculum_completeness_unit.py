"""Unit tests for the zero-omission curriculum completeness validator & release gate."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

from kikiza_api.modules.curriculum.pack import (
    LoadedPack,
    PackContentBlock,
    PackManifest,
    PackProvenance,
    PackQuestion,
    PackSemester,
    PackSource,
    PackSubject,
    PackSubtopic,
    PackTopic,
    PackUnit,
)

_SCRIPT_PATH = Path(__file__).resolve().parents[1] / "scripts" / "curriculum_completeness.py"
_SPEC = importlib.util.spec_from_file_location("curriculum_completeness", _SCRIPT_PATH)
assert _SPEC is not None and _SPEC.loader is not None
_MOD = importlib.util.module_from_spec(_SPEC)
sys.modules["curriculum_completeness"] = _MOD
_SPEC.loader.exec_module(_MOD)

evaluate_completeness = _MOD.evaluate_completeness

_GOOD_EXPLANATION = (
    "Binary Search maintains a closed search interval [low, high] on a sorted array and "
    "halves the remaining candidates on each comparison until the target is located or empty."
)


def _sample_pack(
    *,
    is_demo: bool = True,
    body_markdown: str = _GOOD_EXPLANATION,
    include_question: bool = True,
    include_subtopic: bool = True,
    origin_kind: str = "demo",
    topic_status: str = "approved",
) -> LoadedPack:
    topic_questions = (
        [
            PackQuestion(
                code="q-1",
                prompt="When does Binary Search stop?",
                options=["low == high", "low > high"],
                correct_option_index=1,
                explanation="Window is empty once low exceeds high.",
                sequence_order=0,
                origin_kind=origin_kind,
                status="published",
            )
        ]
        if include_question
        else []
    )
    sub_questions = (
        [
            PackQuestion(
                code="q-2",
                prompt="Why use low + (high - low) // 2?",
                options=["Avoids overflow", "Sorts faster"],
                correct_option_index=0,
                explanation="Keeps intermediate sum within valid index bounds.",
                sequence_order=0,
                origin_kind=origin_kind,
                status="published",
            )
        ]
        if include_question
        else []
    )
    subtopics = (
        [
            PackSubtopic(
                slug="midpoint-overflow",
                title="Midpoint Overflow Safety",
                sequence_order=0,
                status=topic_status,
                provenance=PackProvenance(section_ref="t1.1", import_method="seed_demo"),
                content_blocks=[
                    PackContentBlock(
                        pillar="learn",
                        content_kind="explanation",
                        title="Safe midpoint",
                        body_markdown=body_markdown,
                        sequence_order=0,
                        origin_kind=origin_kind,
                        status="published",
                    )
                ],
                questions=sub_questions,
            )
        ]
        if include_subtopic
        else []
    )
    topic = PackTopic(
        slug="binary-search",
        title="Binary Search",
        sequence_order=0,
        status=topic_status,
        provenance=PackProvenance(section_ref="t1", import_method="seed_demo"),
        content_blocks=[
            PackContentBlock(
                pillar="learn",
                content_kind="explanation",
                title="Core idea",
                body_markdown=body_markdown,
                sequence_order=0,
                origin_kind=origin_kind,
                status="published",
            ),
            PackContentBlock(
                pillar="visualize",
                content_kind="simulation_ref",
                title="Viz",
                body_markdown="Interactive search trace.",
                sequence_order=0,
                origin_kind=origin_kind,
                status="published",
            ),
        ],
        questions=topic_questions,
        subtopics=subtopics,
    )
    return LoadedPack(
        manifest=PackManifest(
            programme_key="btech-cse",
            version_code="test-v1",
            title="Test Pack",
            status="approved",
            is_demo=is_demo,
            source=PackSource(
                source_type="demo_synthetic",
                title="Synthetic Test",
                document_code="TEST-01",
                license_classification="demo_synthetic",
            ),
            semester_files=["sem-01.yaml"],
        ),
        semesters=[
            PackSemester(
                semester_number=1,
                title="Semester 1",
                sequence_order=0,
                subjects=[
                    PackSubject(
                        code="CS101",
                        slug="cs-101",
                        title="CS Foundations",
                        sequence_order=0,
                        status="approved",
                        provenance=PackProvenance(section_ref="s1", import_method="seed_demo"),
                        units=[
                            PackUnit(
                                unit_number=1,
                                title="Searching",
                                sequence_order=0,
                                status="approved",
                                provenance=PackProvenance(
                                    section_ref="u1", import_method="seed_demo"
                                ),
                                topics=[topic],
                            )
                        ],
                    )
                ],
            )
        ],
    )


def _sample_manifest(*, is_demo: bool = True, requires_coding: bool = False) -> dict[str, object]:
    return {
        "schema_version": 1,
        "manifest_id": "test-manifest-v1",
        "is_demo": is_demo,
        "semesters": [
            {
                "id": "sem-1",
                "semester_number": 1,
                "title": "Semester 1",
                "subjects": [
                    {
                        "id": "subj-cs101",
                        "code": "CS101",
                        "slug": "cs-101",
                        "title": "CS Foundations",
                        "units": [
                            {
                                "id": "unit-cs101-1",
                                "unit_number": 1,
                                "title": "Searching",
                                "topics": [
                                    {
                                        "id": "topic-bs",
                                        "slug": "binary-search",
                                        "title": "Binary Search",
                                        "concepts": [
                                            {
                                                "id": "concept-mid",
                                                "slug": "midpoint-overflow",
                                                "title": "Midpoint Overflow Safety",
                                                "requires_practice": True,
                                                "requires_coding": requires_coding,
                                            }
                                        ],
                                    }
                                ],
                            }
                        ],
                    }
                ],
            }
        ],
    }


def test_complete_pack_passes_all_five_dimensions() -> None:
    report = evaluate_completeness(_sample_manifest(), _sample_pack())
    assert report.gate_passed is True
    assert report.failures == []
    for dim in ("structural", "learning", "activity", "quality", "publication"):
        assert report.dimensions[dim]["pct"] == 100.0


def test_missing_concept_fails_structural_gate() -> None:
    report = evaluate_completeness(_sample_manifest(), _sample_pack(include_subtopic=False))
    assert report.gate_passed is False
    assert any(
        f.dimension == "structural" and f.source_id == "concept-mid" for f in report.failures
    )


def test_placeholder_text_fails_learning_gate() -> None:
    report = evaluate_completeness(
        _sample_manifest(),
        _sample_pack(body_markdown="TODO: write a proper synthetic placeholder explanation later."),
    )
    assert report.gate_passed is False
    assert any(f.dimension == "learning" for f in report.failures)


def test_missing_practice_or_coding_fails_activity_gate() -> None:
    r1 = evaluate_completeness(_sample_manifest(), _sample_pack(include_question=False))
    assert r1.gate_passed is False
    assert any(f.dimension == "activity" for f in r1.failures)

    r2 = evaluate_completeness(_sample_manifest(requires_coding=True), _sample_pack())
    assert r2.gate_passed is False
    assert any("kikiza_live" in f.reason for f in r2.failures)


def test_ai_draft_and_demo_mismatch_fail_quality_and_publication_gates() -> None:
    r1 = evaluate_completeness(_sample_manifest(), _sample_pack(origin_kind="ai_draft"))
    assert r1.gate_passed is False
    assert any(f.dimension == "quality" for f in r1.failures)

    r2 = evaluate_completeness(_sample_manifest(is_demo=False), _sample_pack(is_demo=True))
    assert r2.gate_passed is False
    assert any(f.dimension == "publication" and "Synthetic demo" in f.reason for f in r2.failures)


def test_duplicate_question_code_fails_quality_gate() -> None:
    pack = _sample_pack()
    pack.semesters[0].subjects[0].units[0].topics[0].subtopics[0].questions[0].code = "q-1"
    report = evaluate_completeness(_sample_manifest(), pack)
    assert report.gate_passed is False
    assert any(
        f.dimension == "quality" and "Duplicate question code" in f.reason for f in report.failures
    )
