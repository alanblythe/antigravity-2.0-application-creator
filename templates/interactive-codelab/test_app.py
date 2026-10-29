"""Test suite for the {{APP_NAME}} interactive TDD codelab.

Out of the box (`CODELAB_SOLVED` unset), baseline validation tests pass and the
learner challenge is marked `xfail(strict=True)` so scaffold verification exits 0
while guarding against accidental spoilers. Set `CODELAB_SOLVED=1` to run the
strict challenge assertion directly.
"""

from __future__ import annotations

import os

import pytest

from exercise import compute_score

_SOLVED_MODE = os.environ.get("CODELAB_SOLVED") == "1"


def test_compute_score_empty_inputs_returns_zero() -> None:
    assert compute_score([], []) == 0.0


def test_compute_score_mismatched_lengths_raises_value_error() -> None:
    with pytest.raises(ValueError, match="same length"):
        compute_score([1.0, 2.0], [10.0])


def test_compute_score_negative_weight_raises_value_error() -> None:
    with pytest.raises(ValueError, match="non-negative"):
        compute_score([1.0, -0.5], [10.0, 20.0])


@pytest.mark.xfail(
    condition=not _SOLVED_MODE,
    strict=True,
    reason="Learner exercise: fix compute_score in exercise.py",
)
def test_compute_score_weighted_sum_challenge() -> None:
    weights = [0.5, 2.0, 1.5]
    values = [10.0, 20.0, 4.0]
    # Expected: (0.5 * 10.0) + (2.0 * 20.0) + (1.5 * 4.0) = 5.0 + 40.0 + 6.0 = 51.0
    assert compute_score(weights, values) == pytest.approx(51.0)
