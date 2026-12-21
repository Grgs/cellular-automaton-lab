"""Parse and run a compare request from an untrusted JSON payload.

The browser runs the wall itself; this is the Python reference it is checked
against (``tests/unit/test_wall_engine_parity.py``), and what
``python -m tools tilings compare`` runs. Validation failures raise
``PublicApiError`` with a message fit to show.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from backend.contract_validation import parse_bounded_int, parse_optional_bool
from backend.defaults import MAX_GRID_SIZE, MIN_GRID_SIZE
from backend.public_errors import PublicApiError
from backend.simulation.seeding.comparison import (
    DEFAULT_FILMSTRIP_FRAMES,
    DEFAULT_FILMSTRIP_GRID_SIZE,
    DEFAULT_GRID_SIZE,
    DEFAULT_RULE,
    DEFAULT_STEPS,
    MAX_BOARD_CELLS,
    MAX_FILMSTRIP_FRAMES,
    MAX_FILMSTRIP_TILINGS,
    BoardSize,
    compare_seed,
    run_seed_filmstrip,
)
from backend.simulation.seeding.shapes import NAMED_PATTERNS
from backend.simulation.seeding.traversal import DEFAULT_TRAVERSAL, TRAVERSALS
from backend.simulation.topology_catalog import SUPPORTED_GEOMETRIES, geometry_uses_patch_depth

# Guard rails so a single request cannot ask for an unboundedly large sweep.
_MAX_STEPS = 500
_MAX_GRID_SIZE = 64
# One digit per cell of the largest board.
_MAX_SEED_LENGTH = MAX_BOARD_CELLS
_MAX_PATCH_DEPTH = 12
_MAX_EXPLICIT_GEOMETRIES = len(SUPPORTED_GEOMETRIES)


@dataclass(frozen=True)
class CompareRequest:
    seed: str
    rule_name: str
    traversal: str
    steps: int
    grid_size: int
    geometries: tuple[str, ...] | None
    include_states: bool
    pattern: str | None
    board_sizes: dict[str, BoardSize]


def _parse_board_sizes(value: object) -> dict[str, BoardSize]:
    """Read the tilings whose board has its own size, as an opened pattern's does."""
    if value is None:
        return {}
    if not isinstance(value, Mapping):
        raise PublicApiError("'board_sizes' must map geometry keys to sizes.")
    sizes: dict[str, BoardSize] = {}
    for geometry, size in value.items():
        if geometry not in SUPPORTED_GEOMETRIES or not isinstance(size, Mapping):
            raise PublicApiError("'board_sizes' must map supported geometry keys to sizes.")
        width, height = (
            parse_bounded_int(
                size.get(side),
                default=MIN_GRID_SIZE,
                low=MIN_GRID_SIZE,
                high=MAX_GRID_SIZE,
                name=side,
            )
            for side in ("width", "height")
        )
        patch_depth = (
            parse_bounded_int(
                size.get("patch_depth"), default=0, low=0, high=_MAX_PATCH_DEPTH, name="patch_depth"
            )
            if geometry_uses_patch_depth(geometry)
            else None
        )
        sizes[geometry] = (width, height, patch_depth)
    return sizes


def parse_compare_request(payload: Mapping[str, Any]) -> CompareRequest:
    pattern_value = payload.get("pattern")
    pattern = pattern_value if isinstance(pattern_value, str) and pattern_value else None
    if pattern is not None and pattern not in NAMED_PATTERNS:
        raise PublicApiError(
            f"Unknown pattern {pattern!r}. Available: {', '.join(sorted(NAMED_PATTERNS))}."
        )

    seed_value = payload.get("seed")
    if pattern is None:
        # Bit-string mode requires a seed; in pattern mode the seed is ignored.
        if not isinstance(seed_value, str) or not seed_value.strip():
            raise PublicApiError("'seed' must be a non-empty string.")
        seed = seed_value
    else:
        seed = seed_value if isinstance(seed_value, str) else ""
    if len(seed) > _MAX_SEED_LENGTH:
        raise PublicApiError(f"'seed' must be at most {_MAX_SEED_LENGTH} characters.")

    rule_value = payload.get("rule")
    rule_name = rule_value if isinstance(rule_value, str) and rule_value else DEFAULT_RULE

    traversal_value = payload.get("traversal")
    traversal = (
        traversal_value
        if isinstance(traversal_value, str) and traversal_value
        else DEFAULT_TRAVERSAL
    )
    if traversal not in TRAVERSALS:
        raise PublicApiError(
            f"Unknown traversal {traversal!r}. Available: {', '.join(sorted(TRAVERSALS))}."
        )

    steps = parse_bounded_int(
        payload.get("steps"), default=DEFAULT_STEPS, low=1, high=_MAX_STEPS, name="steps"
    )
    grid_size = parse_bounded_int(
        payload.get("grid_size"),
        default=DEFAULT_GRID_SIZE,
        low=2,
        high=_MAX_GRID_SIZE,
        name="grid_size",
    )

    geometries_value = payload.get("geometries")
    geometries: tuple[str, ...] | None = None
    if geometries_value is not None:
        if not isinstance(geometries_value, (list, tuple)):
            raise PublicApiError("'geometries' must be a list of geometry keys.")
        if len(geometries_value) > _MAX_EXPLICIT_GEOMETRIES:
            raise PublicApiError(
                f"'geometries' must list at most {_MAX_EXPLICIT_GEOMETRIES} geometry keys."
            )
        collected = tuple(
            dict.fromkeys(item for item in geometries_value if isinstance(item, str) and item)
        )
        if not collected:
            raise PublicApiError("'geometries' must contain at least one geometry key.")
        geometries = collected

    return CompareRequest(
        seed=seed,
        rule_name=rule_name,
        traversal=traversal,
        steps=steps,
        grid_size=grid_size,
        geometries=geometries,
        include_states=parse_optional_bool(payload, "include_states") or False,
        pattern=pattern,
        board_sizes=_parse_board_sizes(payload.get("board_sizes")),
    )


def run_compare_request(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Validate ``payload``, run the sweep, and return the serialised comparison."""
    request = parse_compare_request(payload)
    comparison = compare_seed(
        seed=request.seed,
        rule_name=request.rule_name,
        geometries=request.geometries,
        traversal=request.traversal,
        steps=request.steps,
        grid_size=request.grid_size,
        include_states=request.include_states,
        pattern=request.pattern,
        board_sizes=request.board_sizes,
    )
    return comparison.to_dict()


@dataclass(frozen=True)
class FilmstripRequest:
    seed: str
    rule_name: str
    traversal: str
    frame_count: int
    grid_size: int
    geometries: tuple[str, ...]
    pattern: str | None
    board_sizes: dict[str, BoardSize]


def parse_filmstrip_request(payload: Mapping[str, Any]) -> FilmstripRequest:
    geometries_value = payload.get("geometries")
    if (
        isinstance(geometries_value, (list, tuple))
        and len(geometries_value) > MAX_FILMSTRIP_TILINGS
    ):
        raise PublicApiError(
            f"'geometries' must list at most {MAX_FILMSTRIP_TILINGS} tilings for side-by-side play."
        )
    base = parse_compare_request(payload)

    # The live filmstrip runs an explicit, small set of tilings side by side,
    # so geometries are required (not an optional "all tilings" sweep) and
    # capped to keep per-frame compute and payload bounded.
    if base.geometries is None:
        raise PublicApiError("'geometries' must list the tilings to run side by side.")
    if len(base.geometries) > MAX_FILMSTRIP_TILINGS:
        raise PublicApiError(
            f"'geometries' must list at most {MAX_FILMSTRIP_TILINGS} tilings for side-by-side play."
        )

    frame_count = parse_bounded_int(
        payload.get("frames"),
        default=DEFAULT_FILMSTRIP_FRAMES,
        low=1,
        high=MAX_FILMSTRIP_FRAMES,
        name="frames",
    )
    grid_size = parse_bounded_int(
        payload.get("grid_size"),
        default=DEFAULT_FILMSTRIP_GRID_SIZE,
        low=2,
        high=_MAX_GRID_SIZE,
        name="grid_size",
    )

    return FilmstripRequest(
        seed=base.seed,
        rule_name=base.rule_name,
        traversal=base.traversal,
        frame_count=frame_count,
        grid_size=grid_size,
        geometries=base.geometries,
        pattern=base.pattern,
        board_sizes=base.board_sizes,
    )


def run_filmstrip_request(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Validate ``payload``, run the synchronized filmstrip, and serialise it."""
    request = parse_filmstrip_request(payload)
    filmstrip = run_seed_filmstrip(
        seed=request.seed,
        rule_name=request.rule_name,
        geometries=request.geometries,
        traversal=request.traversal,
        frame_count=request.frame_count,
        grid_size=request.grid_size,
        pattern=request.pattern,
        board_sizes=request.board_sizes,
    )
    return filmstrip.to_dict()
