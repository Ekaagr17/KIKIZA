"""Regression tests for versioned curriculum manifest schemas (v1 preserved, v2 additive)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

SCHEMA_DIR = Path(__file__).resolve().parents[3] / "curriculum" / "schema"
SCHEMA_V1 = SCHEMA_DIR / "expected-manifest.schema.json"
SCHEMA_V2 = SCHEMA_DIR / "expected-manifest-v2.schema.json"


def _load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]


def _sample_v2_lab(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "id": "demo-cs101-exp-1-2",
        "parent_id": "demo-sem1-cs101",
        "order": 1,
        "semester_number": 1,
        "subject_code": "CS101",
        "subject_title": "Intro to Systems",
        "experiment_number": "1 and 2",
        "is_combined_header": True,
        "covered_experiment_numbers": ["1", "2"],
        "title": "Combined Setup Lab",
        "display_title": "Combined Setup Lab",
        "normalized_display_title": None,
        "editorial_status": "not_needed",
        "editorial_correction_reason": None,
        "source_text": "Experiment 1 and 2: Combined Setup Lab",
        "source_text_recovery_status": "original_complete",
        "aim": None,
        "sub_experiments": [{"label": "i", "text": "Install toolchain."}],
        "source_ambiguities": [],
        "source_document": "Synthetic Handbook.pdf",
        "source_page": 10,
        "source_pdf_page": 10,
        "printed_page": 8,
        "source_section": "CS101 Experiment 1 and 2",
        "origin_label": "source_extracted",
        "extraction_status": "extracted",
        "verification_status": "verified_multiline",
        "correction_reason": None,
        "verified_by_process": "unit_test",
        "introduced_in_version": "v3.2",
    }
    base.update(overrides)
    return base


def test_v1_schema_remains_intact_and_strict() -> None:
    s1 = _load_json(SCHEMA_V1)
    assert s1["properties"]["schema_version"] == {"const": 1}
    lab_def = s1["$defs"]["ManifestLabComponent"]
    assert lab_def["additionalProperties"] is False
    assert lab_def["properties"]["experiment_number"]["type"] == "integer"


def test_v2_schema_supports_string_decimal_combined_and_editorial_fields() -> None:
    s2 = _load_json(SCHEMA_V2)
    assert s2["$schema"] == "https://json-schema.org/draft/2020-12/schema"
    assert s2["additionalProperties"] is False
    assert s2["properties"]["schema_version"]["pattern"] == r"^3\.[2-9](?:\.[0-9]+)?$"

    lab_def = s2["$defs"]["LabComponentV2"]
    assert lab_def["additionalProperties"] is False
    assert lab_def["properties"]["experiment_number"]["type"] == "string"
    for field in (
        "is_combined_header",
        "covered_experiment_numbers",
        "source_text",
        "display_title",
        "normalized_display_title",
        "editorial_status",
        "editorial_correction_reason",
        "sub_experiments",
        "source_ambiguities",
        "source_pdf_page",
        "source_document",
        "source_section",
    ):
        assert field in lab_def["properties"], f"Missing required v2 lab property: {field}"

    # Combined headers must require at least 2 covered experiment numbers.
    rules = lab_def["allOf"]
    combined_rule = next(
        r for r in rules if r["if"]["properties"].get("is_combined_header") == {"const": True}
    )
    assert combined_rule["then"]["properties"]["covered_experiment_numbers"]["minItems"] == 2

    # Normalized records must require normalized_display_title and editorial_correction_reason.
    ed_rule = next(
        r for r in rules if r["if"]["properties"].get("editorial_status") == {"const": "normalized"}
    )
    assert "normalized_display_title" in ed_rule["then"]["required"]
    assert "editorial_correction_reason" in ed_rule["then"]["required"]


def test_synthetic_v2_lab_variants_satisfy_contract() -> None:
    s2 = _load_json(SCHEMA_V2)
    allowed_ver = set(s2["$defs"]["VerificationStatus"]["enum"])
    allowed_ed = set(s2["$defs"]["EditorialStatus"]["enum"])

    combined = _sample_v2_lab()
    assert combined["is_combined_header"] is True
    assert len(combined["covered_experiment_numbers"]) == 2
    assert combined["verification_status"] in allowed_ver
    assert combined["editorial_status"] in allowed_ed

    decimal = _sample_v2_lab(
        id="demo-cs101-exp-3-1",
        experiment_number="3.1",
        is_combined_header=False,
        covered_experiment_numbers=["3.1"],
    )
    assert decimal["experiment_number"] == "3.1"

    normalized = _sample_v2_lab(
        id="demo-cs101-exp-4",
        experiment_number="4",
        is_combined_header=False,
        covered_experiment_numbers=["4"],
        verification_status="source_typo",
        editorial_status="normalized",
        normalized_display_title="Corrected Lab Title",
        editorial_correction_reason="Fixed unambiguous spelling typo.",
    )
    assert normalized["normalized_display_title"] is not None
    assert normalized["editorial_correction_reason"] is not None


@pytest.mark.parametrize("bad_field", ["source_document", "source_pdf_page", "source_text"])
def test_v2_lab_requires_provenance_fields(bad_field: str) -> None:
    s2 = _load_json(SCHEMA_V2)
    assert bad_field in s2["$defs"]["LabComponentV2"]["required"]
