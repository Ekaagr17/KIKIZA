"""Pure SM-2 spaced repetition scheduling algorithm."""

import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

SM2_MIN_QUALITY = 0
SM2_MAX_QUALITY = 5
SM2_MIN_EASE_FACTOR = 1.3
SM2_DEFAULT_EASE_FACTOR = 2.5


@dataclass(frozen=True, slots=True)
class Sm2Result:
    """Computed next scheduling state after a single SM-2 review."""

    repetitions: int
    interval_days: int
    ease_factor: float
    due_at: datetime


def compute_sm2(
    quality: int,
    repetitions: int,
    interval_days: int,
    ease_factor: float,
    now: datetime,
) -> Sm2Result:
    """Compute the next SM-2 state from a recall quality rating (0..5).

    Rules:
    - ``quality < 3`` resets ``repetitions`` to ``0`` and ``interval_days`` to ``1``.
    - ``quality >= 3`` advances ``repetitions`` by ``1`` with intervals:
      first success -> 1 day, second -> 6 days, subsequent -> ``round(interval_days * EF)``.
    - ``ease_factor`` follows the classic SM-2 adjustment and is floored at ``1.3``.
    """
    if isinstance(quality, bool) or not (SM2_MIN_QUALITY <= quality <= SM2_MAX_QUALITY):
        raise ValueError(f"quality must be an integer between 0 and 5, got {quality!r}")
    if isinstance(repetitions, bool) or repetitions < 0:
        raise ValueError(f"repetitions must be >= 0, got {repetitions!r}")
    if isinstance(interval_days, bool) or interval_days < 0:
        raise ValueError(f"interval_days must be >= 0, got {interval_days!r}")
    if isinstance(ease_factor, bool) or not math.isfinite(ease_factor):
        raise ValueError(f"ease_factor must be a finite number, got {ease_factor!r}")
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError("now must be a timezone-aware datetime")

    base_ef = max(SM2_MIN_EASE_FACTOR, float(ease_factor))
    deficit = 5 - quality
    adjusted_ef = base_ef + (0.1 - deficit * (0.08 + deficit * 0.02))
    new_ease_factor = round(max(SM2_MIN_EASE_FACTOR, adjusted_ef), 2)

    if quality < 3:
        new_repetitions = 0
        new_interval_days = 1
    else:
        if repetitions == 0:
            new_interval_days = 1
        elif repetitions == 1:
            new_interval_days = 6
        else:
            effective_interval = max(1, interval_days)
            new_interval_days = max(1, round(effective_interval * new_ease_factor))
        new_repetitions = repetitions + 1

    due_at = now.astimezone(UTC) + timedelta(days=new_interval_days)
    return Sm2Result(
        repetitions=new_repetitions,
        interval_days=new_interval_days,
        ease_factor=new_ease_factor,
        due_at=due_at,
    )
