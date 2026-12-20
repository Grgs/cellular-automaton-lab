"""Edge-neighbour detection for both float and exact-Fraction records.

Both modes share the same private overlap-test helpers, kept colocated with
the public builders since they are only consumed here.
"""

from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Callable, Iterable, Iterator
from fractions import Fraction
from functools import partial
from itertools import combinations

from .geometry import canonical_edge, exact_canonical_edge
from .types import (
    COORDINATE_PRECISION,
    ExactNeighborMode,
    ExactPatchRecord,
    NeighborMode,
    PatchRecord,
)

ExactLineKey = tuple[int, int, Fraction]
FloatLineKey = tuple[float, float, float]
FLOAT_LINE_KEY_PRECISION = 6


def _normalized_exact_direction(
    start: tuple[Fraction, Fraction],
    end: tuple[Fraction, Fraction],
) -> tuple[int, int] | None:
    delta_x = end[0] - start[0]
    delta_y = end[1] - start[1]
    if delta_x == 0 and delta_y == 0:
        return None

    common_denominator = math.lcm(delta_x.denominator, delta_y.denominator)
    integer_x = delta_x.numerator * (common_denominator // delta_x.denominator)
    integer_y = delta_y.numerator * (common_denominator // delta_y.denominator)
    divisor = math.gcd(abs(integer_x), abs(integer_y))
    unit_x = integer_x // divisor
    unit_y = integer_y // divisor
    if unit_x < 0 or (unit_x == 0 and unit_y < 0):
        unit_x = -unit_x
        unit_y = -unit_y
    return unit_x, unit_y


def _exact_line_key(
    start: tuple[Fraction, Fraction],
    end: tuple[Fraction, Fraction],
) -> ExactLineKey | None:
    direction = _normalized_exact_direction(start, end)
    if direction is None:
        return None
    unit_x, unit_y = direction
    offset = (unit_x * start[1]) - (unit_y * start[0])
    return unit_x, unit_y, offset


def _float_line_key(
    start: tuple[float, float],
    end: tuple[float, float],
) -> FloatLineKey | None:
    delta_x = end[0] - start[0]
    delta_y = end[1] - start[1]
    length = math.hypot(delta_x, delta_y)
    if math.isclose(length, 0.0, abs_tol=1e-12):
        return None
    unit_x = delta_x / length
    unit_y = delta_y / length
    if unit_x < 0 or (math.isclose(unit_x, 0.0, abs_tol=1e-12) and unit_y < 0):
        unit_x = -unit_x
        unit_y = -unit_y
    offset = (unit_x * start[1]) - (unit_y * start[0])
    return (
        round(unit_x, FLOAT_LINE_KEY_PRECISION),
        round(unit_y, FLOAT_LINE_KEY_PRECISION),
        round(offset, FLOAT_LINE_KEY_PRECISION),
    )


def _edges_overlap_with_positive_length(
    first_left: tuple[float, float],
    first_right: tuple[float, float],
    second_left: tuple[float, float],
    second_right: tuple[float, float],
    *,
    tolerance: float = 1e-7,
) -> bool:
    delta_x = first_right[0] - first_left[0]
    delta_y = first_right[1] - first_left[1]
    if math.isclose(delta_x, 0.0, abs_tol=tolerance) and math.isclose(
        delta_y,
        0.0,
        abs_tol=tolerance,
    ):
        return False

    def _cross(
        origin: tuple[float, float],
        point: tuple[float, float],
    ) -> float:
        return (delta_x * (point[1] - origin[1])) - (delta_y * (point[0] - origin[0]))

    if (
        abs(_cross(first_left, second_left)) > tolerance
        or abs(_cross(first_left, second_right)) > tolerance
    ):
        return False

    axis = 0 if abs(delta_x) >= abs(delta_y) else 1
    first_start, first_end = sorted((first_left[axis], first_right[axis]))
    second_start, second_end = sorted((second_left[axis], second_right[axis]))
    overlap_start = max(first_start, second_start)
    overlap_end = min(first_end, second_end)
    return overlap_end - overlap_start > tolerance


def _exact_edges_overlap_with_positive_length(
    first_left: tuple[Fraction, Fraction],
    first_right: tuple[Fraction, Fraction],
    second_left: tuple[Fraction, Fraction],
    second_right: tuple[Fraction, Fraction],
) -> bool:
    delta_x = first_right[0] - first_left[0]
    delta_y = first_right[1] - first_left[1]
    if delta_x == 0 and delta_y == 0:
        return False

    def _cross(
        origin: tuple[Fraction, Fraction],
        point: tuple[Fraction, Fraction],
    ) -> Fraction:
        return (delta_x * (point[1] - origin[1])) - (delta_y * (point[0] - origin[0]))

    if _cross(first_left, second_left) != 0 or _cross(first_left, second_right) != 0:
        return False

    axis = 0 if delta_x != 0 else 1
    first_start, first_end = sorted((first_left[axis], first_right[axis]))
    second_start, second_end = sorted((second_left[axis], second_right[axis]))
    overlap_start = max(first_start, second_start)
    overlap_end = min(first_end, second_end)
    return overlap_end > overlap_start


def _symmetric_neighbors(
    cell_ids: Iterable[str],
    pairs: Iterable[tuple[str, str]],
) -> dict[str, tuple[str, ...]]:
    neighbor_sets: dict[str, set[str]] = {cell_id: set() for cell_id in cell_ids}
    for left, right in pairs:
        neighbor_sets[left].add(right)
        neighbor_sets[right].add(left)
    return {cell_id: tuple(sorted(neighbors)) for cell_id, neighbors in neighbor_sets.items()}


def _edges[P](vertices: tuple[P, ...]) -> Iterator[tuple[P, P]]:
    for index, left in enumerate(vertices):
        yield left, vertices[(index + 1) % len(vertices)]


def _connect_full_edges[P, K](
    polygons: list[tuple[str, tuple[P, ...]]],
    edge_key: Callable[[P, P], K],
) -> dict[str, tuple[str, ...]]:
    """Join the two owners of every edge that exactly two cells share."""
    owners_by_edge: dict[K, set[str]] = defaultdict(set)
    for cell_id, vertices in polygons:
        for left, right in _edges(vertices):
            owners_by_edge[edge_key(left, right)].add(cell_id)

    def _pairs() -> Iterator[tuple[str, str]]:
        for owners in owners_by_edge.values():
            if len(owners) == 2:
                first, second = owners
                yield first, second

    return _symmetric_neighbors((cell_id for cell_id, _ in polygons), _pairs())


def _connect_overlapping_segments[P, K](
    polygons: list[tuple[str, tuple[P, ...]]],
    line_key: Callable[[P, P], K | None],
    overlaps: Callable[[P, P, P, P], bool],
) -> dict[str, tuple[str, ...]]:
    """Join cells whose edges share a positive length, as at a T-junction."""
    edges_by_line: dict[K, list[tuple[str, P, P]]] = defaultdict(list)
    for cell_id, vertices in polygons:
        for left, right in _edges(vertices):
            key = line_key(left, right)
            if key is not None:
                edges_by_line[key].append((cell_id, left, right))

    def _pairs() -> Iterator[tuple[str, str]]:
        for edges in edges_by_line.values():
            for (first_id, a, b), (second_id, c, d) in combinations(edges, 2):
                if first_id != second_id and overlaps(a, b, c, d):
                    yield first_id, second_id

    return _symmetric_neighbors((cell_id for cell_id, _ in polygons), _pairs())


def build_exact_neighbors(
    records: list[ExactPatchRecord],
    *,
    neighbor_mode: ExactNeighborMode = "full_edge",
) -> dict[str, tuple[str, ...]]:
    polygons = [(record["id"], record["vertices"]) for record in records]
    if neighbor_mode == "full_edge":
        return _connect_full_edges(polygons, exact_canonical_edge)
    return _connect_overlapping_segments(
        polygons, _exact_line_key, _exact_edges_overlap_with_positive_length
    )


def build_edge_neighbors(
    records: list[PatchRecord],
    *,
    edge_precision: int = COORDINATE_PRECISION,
    neighbor_mode: NeighborMode = "full_edge",
) -> dict[str, tuple[str, ...]]:
    polygons = [(record["id"], record["vertices"]) for record in records]
    if neighbor_mode == "segment_overlap":
        return _connect_overlapping_segments(
            polygons, _float_line_key, _edges_overlap_with_positive_length
        )
    return _connect_full_edges(polygons, partial(canonical_edge, precision=edge_precision))
