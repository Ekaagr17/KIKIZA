"""Pure F-06-compliant grading helpers (never executes untrusted student code).

All output comparisons operate strictly on raw stdout strings normalized inside the
trusted FastAPI process — visualization trace steps are never inspected. Multi-case
sandbox code execution remains disabled whenever ``KIKIZA_EXECUTION_ENABLED=false``.
"""

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, model_validator

ComparisonMode = Literal["exact", "trimmed_lines"]

CODING_GRADER_DISABLED_REASON = (
    "Multi-case coding grading requires KIKIZA_EXECUTION_ENABLED=true and an isolated worker."
)
_MAX_FEEDBACK_OUTPUT_CHARS = 4096


class PublicTestFeedback(BaseModel):
    """Student-safe test case feedback; hidden cases never carry raw or expected outputs."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    label: str
    is_hidden: bool
    passed: bool
    actual_stdout: str | None = None
    expected_output: str | None = None
    hint_on_fail: str | None = None

    @model_validator(mode="after")
    def _enforce_hidden_redaction(self) -> Self:
        if self.is_hidden and (self.actual_stdout is not None or self.expected_output is not None):
            raise ValueError("Hidden test feedback must never expose actual or expected output")
        if self.passed and self.hint_on_fail is not None:
            raise ValueError("Passing test feedback must not include hint_on_fail")
        return self


def _normalize_newlines(value: str) -> str:
    if not isinstance(value, str):
        raise TypeError("Expected raw stdout string")
    return value.replace("\r\n", "\n")


def _normalize_trimmed_lines(value: str) -> list[str]:
    lines = [line.rstrip() for line in _normalize_newlines(value).split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return lines


def _truncate_output(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = _normalize_newlines(value)
    if len(normalized) <= _MAX_FEEDBACK_OUTPUT_CHARS:
        return normalized
    return normalized[:_MAX_FEEDBACK_OUTPUT_CHARS]


def compare_raw_output(
    actual_stdout: str,
    expected_output: str,
    mode: ComparisonMode = "exact",
) -> bool:
    """Compare raw stdout against trusted expected output without reading trace steps."""
    actual_norm = _normalize_newlines(actual_stdout)
    expected_norm = _normalize_newlines(expected_output)

    if mode == "exact":
        return actual_norm == expected_norm
    if mode == "trimmed_lines":
        return _normalize_trimmed_lines(actual_norm) == _normalize_trimmed_lines(expected_norm)
    raise ValueError(f"Unsupported comparison mode: {mode}")


def build_public_test_feedback(
    test_label: str,
    is_hidden: bool,
    passed: bool,
    actual_stdout: str | None = None,
    expected_output: str | None = None,
    hint_on_fail: str | None = None,
) -> PublicTestFeedback:
    """Build student-visible feedback while guaranteeing hidden outputs never leak."""
    hint = hint_on_fail if (not passed and hint_on_fail) else None
    if is_hidden:
        return PublicTestFeedback(
            label=test_label,
            is_hidden=True,
            passed=passed,
            actual_stdout=None,
            expected_output=None,
            hint_on_fail=hint,
        )
    return PublicTestFeedback(
        label=test_label,
        is_hidden=False,
        passed=passed,
        actual_stdout=_truncate_output(actual_stdout),
        expected_output=_truncate_output(expected_output),
        hint_on_fail=hint,
    )


def score_assessment_mcq(correct_option_index: int, selected_option_index: int) -> bool:
    """Grade an MCQ strictly by integer index equality (rejects bool and negative values)."""
    if isinstance(correct_option_index, bool) or isinstance(selected_option_index, bool):
        return False
    if correct_option_index < 0 or selected_option_index < 0:
        return False
    return selected_option_index == correct_option_index


def compute_score_summary(
    earned_points: int,
    total_points: int,
    passing_score_pct: int,
) -> tuple[int, bool]:
    """Compute floored integer percentage and pass decision (fails closed if total <= 0)."""
    if total_points <= 0:
        return 0, False
    bounded_earned = max(0, min(earned_points, total_points))
    score_pct = (bounded_earned * 100) // total_points
    return score_pct, score_pct >= passing_score_pct
