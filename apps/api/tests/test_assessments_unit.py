"""Unit tests for the assessments module: F-06 grader, strict schemas, models, and OpenAPI."""

import uuid
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.routing import APIRoute
from pydantic import ValidationError

from praxis_api.db.base import Base
from praxis_api.modules.assessments import models as assessment_models
from praxis_api.modules.assessments.grader import (
    CODING_GRADER_DISABLED_REASON,
    PublicTestFeedback,
    build_public_test_feedback,
    compare_raw_output,
    compute_score_summary,
    score_assessment_mcq,
)
from praxis_api.modules.assessments.router import router as assessments_router
from praxis_api.modules.assessments.schemas import (
    AssessmentAnswerSubmission,
    AssessmentSubmitRequest,
)
from praxis_api.modules.auth.dependencies import require_csrf_user, require_current_user


def _collect_schema_properties(
    node: Any,
    components: dict[str, Any],
    visited: set[str] | None = None,
) -> set[str]:
    """Recursively gather every property name referenced by an OpenAPI schema node."""
    if visited is None:
        visited = set()
    props: set[str] = set()
    if isinstance(node, dict):
        if "$ref" in node:
            ref_name = node["$ref"].rsplit("/", 1)[-1]
            if ref_name not in visited:
                visited.add(ref_name)
                props.update(
                    _collect_schema_properties(components.get(ref_name, {}), components, visited)
                )
        if "properties" in node and isinstance(node["properties"], dict):
            for key, subschema in node["properties"].items():
                props.add(key)
                props.update(_collect_schema_properties(subschema, components, visited))
        for key in ("items", "additionalProperties"):
            if key in node:
                props.update(_collect_schema_properties(node[key], components, visited))
        for key in ("anyOf", "oneOf", "allOf"):
            if key in node and isinstance(node[key], list):
                for item in node[key]:
                    props.update(_collect_schema_properties(item, components, visited))
    return props


def _build_standalone_app() -> FastAPI:
    app = FastAPI()
    app.include_router(assessments_router, prefix="/api/v1")
    return app


def test_compare_raw_output_exact_mode() -> None:
    assert compare_raw_output("hello\nworld\n", "hello\nworld\n", "exact") is True
    assert compare_raw_output("hello\r\nworld\r\n", "hello\nworld\n", "exact") is True
    assert compare_raw_output("", "", "exact") is True
    assert compare_raw_output("hello ", "hello", "exact") is False
    assert compare_raw_output("hello", "hello\n", "exact") is False
    assert compare_raw_output("a\nb", "a\n c", "exact") is False


def test_compare_raw_output_trimmed_lines_mode() -> None:
    assert compare_raw_output("1 2  \n3 4\n\n", "1 2\n3 4", "trimmed_lines") is True
    assert compare_raw_output("a\r\nb \r\n\r\n", "a\nb\n", "trimmed_lines") is True
    assert compare_raw_output("", "", "trimmed_lines") is True
    assert compare_raw_output("   \n\n", "", "trimmed_lines") is True
    # Leading indentation and internal blank lines remain significant.
    assert compare_raw_output("  a\nb", "a\nb", "trimmed_lines") is False
    assert compare_raw_output("a\n\nb", "a\nb", "trimmed_lines") is False


def test_compare_raw_output_rejects_invalid_mode_and_non_strings() -> None:
    with pytest.raises(ValueError, match="Unsupported comparison mode"):
        compare_raw_output("a", "a", "fuzzy")  # type: ignore[arg-type]

    class EvilObject:
        def __repr__(self) -> str:
            raise AssertionError("__repr__ must never be invoked")

        def __str__(self) -> str:
            raise AssertionError("__str__ must never be invoked")

    with pytest.raises(TypeError):
        compare_raw_output(EvilObject(), "expected", "exact")  # type: ignore[arg-type]


def test_build_public_test_feedback_hides_hidden_outputs_strictly() -> None:
    secret_expected = "TOP_SECRET_EXPECTED_42"
    raw_student_stdout = "RAW_STUDENT_OUTPUT_99"

    failed = build_public_test_feedback(
        test_label="Hidden edge case",
        is_hidden=True,
        passed=False,
        actual_stdout=raw_student_stdout,
        expected_output=secret_expected,
        hint_on_fail="Check negative input handling.",
    )
    assert failed.label == "Hidden edge case"
    assert failed.is_hidden is True
    assert failed.passed is False
    assert failed.actual_stdout is None
    assert failed.expected_output is None
    assert failed.hint_on_fail == "Check negative input handling."

    serialized = failed.model_dump(exclude_none=True)
    assert set(serialized.keys()) == {"label", "is_hidden", "passed", "hint_on_fail"}
    assert secret_expected not in failed.model_dump_json()
    assert raw_student_stdout not in failed.model_dump_json()
    assert secret_expected not in repr(failed)
    assert raw_student_stdout not in repr(failed)

    passed = build_public_test_feedback(
        test_label="Hidden edge case",
        is_hidden=True,
        passed=True,
        actual_stdout=raw_student_stdout,
        expected_output=secret_expected,
        hint_on_fail="Should not appear on pass",
    )
    assert passed.actual_stdout is None
    assert passed.expected_output is None
    assert passed.hint_on_fail is None
    assert set(passed.model_dump(exclude_none=True).keys()) == {"label", "is_hidden", "passed"}


def test_build_public_test_feedback_shows_public_outputs_and_validates_direct_model() -> None:
    fb = build_public_test_feedback(
        test_label="Sample 1",
        is_hidden=False,
        passed=False,
        actual_stdout="3\r\n",
        expected_output="4\r\n",
        hint_on_fail="Remember off-by-one bounds.",
    )
    assert fb.is_hidden is False
    assert fb.actual_stdout == "3\n"
    assert fb.expected_output == "4\n"
    assert fb.hint_on_fail == "Remember off-by-one bounds."

    with pytest.raises(ValidationError):
        PublicTestFeedback(
            label="Direct leak attempt",
            is_hidden=True,
            passed=False,
            expected_output="secret",
        )
    with pytest.raises(ValidationError):
        PublicTestFeedback(
            label="Direct leak attempt",
            is_hidden=True,
            passed=False,
            actual_stdout="raw",
        )
    assert "PRAXIS_EXECUTION_ENABLED=false" not in CODING_GRADER_DISABLED_REASON
    assert "PRAXIS_EXECUTION_ENABLED=true" in CODING_GRADER_DISABLED_REASON


def test_score_assessment_mcq_and_score_summary() -> None:
    assert score_assessment_mcq(2, 2) is True
    assert score_assessment_mcq(2, 1) is False
    assert score_assessment_mcq(-1, -1) is False
    assert score_assessment_mcq(1, -1) is False
    assert score_assessment_mcq(1, True) is False
    assert score_assessment_mcq(False, 0) is False

    # Floors percentage so a 69.x% attempt never rounds up to pass a 70% threshold.
    assert compute_score_summary(69, 100, 70) == (69, False)
    assert compute_score_summary(2, 3, 67) == (66, False)
    assert compute_score_summary(7, 10, 70) == (70, True)
    assert compute_score_summary(0, 0, 0) == (0, False)


def test_submit_schemas_forbid_client_supplied_scores_and_duplicates() -> None:
    qid = uuid.uuid4()
    valid = AssessmentSubmitRequest(
        answers=[AssessmentAnswerSubmission(question_id=qid, selected_option_index=1)]
    )
    assert len(valid.answers) == 1

    for forbidden_payload in (
        {"answers": [], "score_pct": 100},
        {"answers": [], "earned_points": 20},
        {"answers": [], "total_points": 20},
        {"answers": [], "passed": True},
        {"answers": [], "status": "submitted"},
        {"answers": [], "user_id": str(uuid.uuid4())},
    ):
        with pytest.raises(ValidationError):
            AssessmentSubmitRequest.model_validate(forbidden_payload)

    for forbidden_answer in (
        {"question_id": str(qid), "selected_option_index": 0, "is_correct": True},
        {"question_id": str(qid), "selected_option_index": 0, "points_earned": 10},
        {"question_id": str(qid), "selected_option_index": 0, "explanation": "injected"},
        {"question_id": str(qid), "selected_option_index": -1},
    ):
        with pytest.raises(ValidationError):
            AssessmentAnswerSubmission.model_validate(forbidden_answer)

    with pytest.raises(ValidationError, match="Duplicate question_id"):
        AssessmentSubmitRequest(
            answers=[
                AssessmentAnswerSubmission(question_id=qid, selected_option_index=0),
                AssessmentAnswerSubmission(question_id=qid, selected_option_index=1),
            ]
        )


def test_openapi_public_assessment_gets_never_expose_answer_keys() -> None:
    app = _build_standalone_app()
    spec = app.openapi()
    paths = spec["paths"]
    components = spec["components"]["schemas"]

    assert set(paths.keys()) == {
        "/api/v1/assessments",
        "/api/v1/assessments/{slug}",
        "/api/v1/assessments/{slug}/sessions",
        "/api/v1/assessments/sessions/me",
        "/api/v1/assessments/sessions/{session_id}",
        "/api/v1/assessments/sessions/{session_id}/submit",
    }

    for path, method in (
        ("/api/v1/assessments", "get"),
        ("/api/v1/assessments/{slug}", "get"),
        ("/api/v1/assessments/{slug}/sessions", "post"),
    ):
        ok_code = "201" if method == "post" else "200"
        schema_20x = paths[path][method]["responses"][ok_code]["content"]["application/json"][
            "schema"
        ]
        props = _collect_schema_properties(schema_20x, components)
        assert "correct_option_index" not in props
        assert "explanation" not in props


def test_router_enforces_auth_and_csrf_dependencies() -> None:
    deps_by_route: dict[tuple[str, frozenset[str]], set[Any]] = {}
    for route in assessments_router.routes:
        if isinstance(route, APIRoute):
            dep_calls = {dep.call for dep in route.dependant.dependencies}
            deps_by_route[(route.path, frozenset(route.methods))] = dep_calls

    assert require_current_user in deps_by_route[("/assessments/sessions/me", frozenset({"GET"}))]
    assert (
        require_current_user
        in deps_by_route[("/assessments/sessions/{session_id}", frozenset({"GET"}))]
    )
    assert require_csrf_user in deps_by_route[("/assessments/{slug}/sessions", frozenset({"POST"}))]
    assert (
        require_csrf_user
        in deps_by_route[("/assessments/sessions/{session_id}/submit", frozenset({"POST"}))]
    )


def test_models_registered_with_expected_tables_and_constraints() -> None:
    assert assessment_models.Assessment.__tablename__ == "assessments"
    assert assessment_models.AssessmentQuestion.__tablename__ == "assessment_questions"
    assert assessment_models.AssessmentSession.__tablename__ == "assessment_sessions"
    assert assessment_models.AssessmentResponse.__tablename__ == "assessment_responses"

    for table_name in (
        "assessments",
        "assessment_questions",
        "assessment_sessions",
        "assessment_responses",
    ):
        assert table_name in Base.metadata.tables

    aq_uniques = {
        c.name
        for c in Base.metadata.tables["assessment_questions"].constraints
        if c.name and c.name.startswith("uq_")
    }
    assert "uq_assessment_questions_assessment_question" in aq_uniques
    assert "uq_assessment_questions_assessment_order" in aq_uniques

    ar_uniques = {
        c.name
        for c in Base.metadata.tables["assessment_responses"].constraints
        if c.name and c.name.startswith("uq_")
    }
    assert "uq_assessment_responses_session_question" in ar_uniques
