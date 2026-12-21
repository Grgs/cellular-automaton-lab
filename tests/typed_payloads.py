from __future__ import annotations


def _require_str(value: object, *, context: str) -> str:
    if not isinstance(value, str):
        raise AssertionError(f"{context} must be a string.")
    return value


def _require_int(value: object, *, context: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise AssertionError(f"{context} must be an integer.")
    return value


def _require_float(value: object, *, context: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise AssertionError(f"{context} must be numeric.")
    return float(value)
