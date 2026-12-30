"""Pure server-side grading engine for single-choice, multi-select, and numerical questions.

Zero DB coupling — cleanly unit-tested across edge cases (empty submissions, duplicate indices,
negative numerical values, decimal precision, floating-point tolerance, NaN/Inf).
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from decimal import Decimal, InvalidOperation


class InvalidSubmissionError(ValueError):
    """Raised when a student submission is malformed, empty, or out of bounds."""


def validate_string_options(options: object) -> list[str]:
    if not isinstance(options, list) or not all(
        isinstance(item, str) and len(item) > 0 for item in options
    ):
        raise ValueError("Question options are malformed")
    return options


def parse_decimal_value(raw: float | int | str | Decimal) -> Decimal:
    """Convert numeric input to finite Decimal (rejects NaN, Infinity, non-numeric)."""
    if isinstance(raw, bool):
        raise InvalidSubmissionError("Boolean values are not valid numerical answers")
    if isinstance(raw, float) and (math.isnan(raw) or math.isinf(raw)):
        raise InvalidSubmissionError("Numerical answer must be a finite number")
    try:
        dec = raw if isinstance(raw, Decimal) else Decimal(str(raw).strip())
    except (InvalidOperation, ValueError) as exc:
        raise InvalidSubmissionError("Numerical answer must be a valid decimal number") from exc
    if not dec.is_finite():
        raise InvalidSubmissionError("Numerical answer must be finite")
    return dec


def _parse_expected_numerical_from_option(option_text: str) -> Decimal | None:
    try:
        cleaned = option_text.strip().rstrip("%").strip()
        dec = Decimal(cleaned)
        return dec if dec.is_finite() else None
    except InvalidOperation, ValueError:
        return None


def grade_submission(
    *,
    question_type: str,
    options: Sequence[str],
    correct_option_index: int,
    correct_indices: Sequence[int] | None,
    tolerance: Decimal | None,
    selected_option_index: int | None,
    selected_option_indices: Sequence[int] | None,
    submitted_numerical: float | str | Decimal | None,
) -> tuple[bool, int, list[int] | None, Decimal | None]:
    """Grade one student submission and return ``(is_correct, stored_idx, indices, numeric)``."""
    n_opts = len(options)

    if question_type == "multi_select":
        if selected_option_indices is None or len(selected_option_indices) == 0:
            raise InvalidSubmissionError("Select at least one option for a multi-select question")
        normalized = sorted({int(i) for i in selected_option_indices})
        for idx in normalized:
            if idx < 0 or idx >= n_opts:
                raise InvalidSubmissionError(
                    f"Option index {idx} is out of bounds (0..{max(n_opts - 1, 0)})"
                )
        expected_set = (
            sorted({int(i) for i in correct_indices})
            if correct_indices
            else [int(correct_option_index)]
        )
        return (normalized == expected_set, normalized[0], normalized, None)

    if submitted_numerical is not None:
        if question_type != "numerical":
            raise InvalidSubmissionError(
                "Numerical submissions are only accepted for numerical questions"
            )
        submitted_dec = parse_decimal_value(submitted_numerical)
        if not (0 <= correct_option_index < n_opts):
            raise ValueError("Question answer key is out of bounds")
        expected_dec = _parse_expected_numerical_from_option(options[correct_option_index])
        if expected_dec is None:
            raise InvalidSubmissionError(
                "This numerical question expects an option selection rather than free numeric input"
            )
        tol = tolerance if tolerance is not None and tolerance >= 0 else Decimal("0.001")
        is_correct = abs(submitted_dec - expected_dec) <= tol
        return (is_correct, 0, None, submitted_dec)

    # Standard single-choice path (mcq, true_false, conceptual, numerical via option, etc.)
    if selected_option_index is None:
        raise InvalidSubmissionError("Select an option (or enter a numerical answer) to submit")
    if selected_option_index < 0 or selected_option_index >= n_opts:
        raise InvalidSubmissionError(
            f"selected_option_index must be between 0 and {max(n_opts - 1, 0)}"
        )
    return (
        selected_option_index == correct_option_index,
        selected_option_index,
        None,
        None,
    )
