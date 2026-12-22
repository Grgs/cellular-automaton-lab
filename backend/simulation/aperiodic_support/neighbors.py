"""Edge-neighbour detection for both float and exact-Fraction records.

Exact records group edges by their exact supporting line. Float records are
compared within a tolerance, after bucketing edges spatially, because rounded
coordinates leave shared edges slightly off one another's line.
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


_FloatPoint = tuple[float, float]
_FloatEdge = tuple[_FloatPoint, _FloatPoint, float]

# Float contacts are judged within a tolerance scaled to the patch's typical
# edge, with an absolute floor for generators that round vertices to six
# places: their shared edges sit a few 1e-7 off one another's line.
_FLOAT_RELATIVE_TOLERANCE = 1e-5
_FLOAT_ABSOLUTE_TOLERANCE = 2e-6


def _float_edges_share_length(
    first: _FloatEdge,
    second: _FloatEdge,
    tolerance: float,
) -> bool:
    """Whether ``second`` lies on ``first``'s line and overlaps it by more than ``tolerance``."""
    (ax, ay), (bx, by), length = first
    unit_x = (bx - ax) / length
    unit_y = (by - ay) / length
    projections = []
    for px, py in second[:2]:
        offset_x = px - ax
        offset_y = py - ay
        if abs(offset_x * unit_y - offset_y * unit_x) > tolerance:
            return False
        projections.append(offset_x * unit_x + offset_y * unit_y)
    overlap = min(length, max(projections)) - max(0.0, min(projections))
    return overlap > tolerance


def _connect_overlapping_float_segments(
    polygons: list[tuple[str, tuple[_FloatPoint, ...]]],
) -> dict[str, tuple[str, ...]]:
    """Join cells whose edges share a positive length, as at a T-junction.

    Edges are bucketed on a grid of about one typical edge length, by their
    bounding boxes, so near-identical lines are compared directly rather than
    through rounded line keys, which split a line that straddles a rounding
    boundary.
    """
    edges: list[tuple[str, _FloatEdge]] = []
    for cell_id, vertices in polygons:
        for left, right in _edges(vertices):
            length = math.hypot(right[0] - left[0], right[1] - left[1])
            if length > 0.0:
                edges.append((cell_id, (left, right, length)))
    if not edges:
        return _symmetric_neighbors((cell_id for cell_id, _ in polygons), ())

    lengths = sorted(edge[2] for _, edge in edges)
    cell_size = lengths[len(lengths) // 2]
    tolerance = max(_FLOAT_RELATIVE_TOLERANCE * cell_size, _FLOAT_ABSOLUTE_TOLERANCE)

    buckets: dict[tuple[int, int], list[int]] = defaultdict(list)
    for index, (_, (left, right, _)) in enumerate(edges):
        min_x = math.floor((min(left[0], right[0]) - tolerance) / cell_size)
        max_x = math.floor((max(left[0], right[0]) + tolerance) / cell_size)
        min_y = math.floor((min(left[1], right[1]) - tolerance) / cell_size)
        max_y = math.floor((max(left[1], right[1]) + tolerance) / cell_size)
        for grid_x in range(min_x, max_x + 1):
            for grid_y in range(min_y, max_y + 1):
                buckets[(grid_x, grid_y)].append(index)

    linked: set[tuple[str, str]] = set()
    for indexes in buckets.values():
        for first_index, second_index in combinations(indexes, 2):
            first_id, first = edges[first_index]
            second_id, second = edges[second_index]
            if first_id == second_id:
                continue
            pair = (first_id, second_id) if first_id < second_id else (second_id, first_id)
            if pair in linked:
                continue
            # Test from the longer edge so a short edge lying inside it projects
            # onto its span.
            if first[2] < second[2]:
                first, second = second, first
            if _float_edges_share_length(first, second, tolerance):
                linked.add(pair)

    return _symmetric_neighbors((cell_id for cell_id, _ in polygons), linked)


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
        return _connect_overlapping_float_segments(polygons)
    return _connect_full_edges(polygons, partial(canonical_edge, precision=edge_precision))
