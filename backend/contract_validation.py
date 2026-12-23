from __future__ import annotations

from typing import Any, Literal

from backend.public_errors import PublicApiError

SNAPSHOT_VERSION: Literal[5] = 5


def parse_bounded_int(value: Any, *, default: int, low: int, high: int, name: str) -> int:
    if value is None or value == "":
        return default
    try:
        parsed = int(value)
    except (TypeError, ValueError) as error:
        raise PublicApiError(f"'{name}' must be an integer.") from error
    if parsed < low or parsed > high:
        raise PublicApiError(f"'{name}' must be between {low} and {high}.")
    return parsed
