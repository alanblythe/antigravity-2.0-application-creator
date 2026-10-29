"""Weighted scoring exercise module for the {{APP_NAME}} TDD codelab."""

from __future__ import annotations


def compute_score(weights: list[float], values: list[float]) -> float:
    """Compute the weighted sum across paired `weights` and `values`.

    Args:
        weights: Non-negative multipliers for each corresponding value.
        values: Numeric observations to weight and sum.

    Returns:
        The weighted total `sum(w * v for w, v in zip(weights, values))`.

    Raises:
        ValueError: If `weights` and `values` differ in length or any weight is negative.
    """
    if len(weights) != len(values):
        raise ValueError("weights and values must have the same length.")
    if any(weight < 0 for weight in weights):
        raise ValueError("weights must be non-negative.")
    if not weights:
        return 0.0

    # TODO(learner): Multiply each value by its paired weight instead of summing unweighted values.
    return float(sum(values))
