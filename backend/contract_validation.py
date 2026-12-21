from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Literal, NoReturn

from backend.public_errors import PublicApiError

SNAPSHOT_VERSION: Literal[5] = 5


class ContractValidationError(PublicApiError):
    """Raised when a command or persisted payload is malformed."""


def _raise_validation(message: str, exc: Exception | None = None) -> NoReturn:
    if exc is None:
        raise ContractValidationError(message)
    raise ContractValidationError(message) from exc


def parse_optional_bool(payload: Mapping[str, object], key: str) -> bool | None:
    value = payload.get(key)
    if value in (None, ""):
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in {"true", "1", "yes", "on"}:
            return True
        if normalized in {"false", "0", "no", "off"}:
            return False
    _raise_validation(f"'{key}' must be a boolean.")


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
