"""Multigrid (de Bruijn) construction for Penrose-family tilings.

Implements the algebraic dual construction from de Bruijn's 1981 paper
*Algebraic theory of Penrose's non-periodic tilings of the plane*
(https://www.math.brown.edu/reschwar/M272/pentagrid.pdf), using the
multi-line intersection grouping technique from Aatish Bhatia's Pattern
Collider (https://github.com/aatishb/patterncollider).

Construction:

For an N-fold multigrid with N families of equally-spaced parallel lines
(family i has all lines with normal direction
``e_i = (cos(2*pi*i/N), sin(2*pi*i/N))`` and equation
``e_i . point = O_i + k`` for integer ``k``), each tile of the dual tiling
is associated with one intersection point in the multigrid plane. The dual
vertex for a point ``p`` is

    dual(p) = sum_{i=0..N-1} floor(e_i . p - O_i) * e_i

For "regular" offsets (no collinearity among line families) every
intersection has exactly two lines and the dual polygon is a 4-vertex
rhombus -- recovering Penrose's P3 thick + thin rhomb tiling for N = 5.
For "singular" offsets (sum to an integer, or special offset values such
as 0 or 1/N), some intersections have three or more lines coinciding at
the same point; their dual polygons have ``2k`` vertices (where ``k`` is
the number of coincident lines).

This module exposes:

* ``MultigridCell`` -- a dataclass for a single dual polygon.
* ``build_multigrid_cells`` -- enumerate all cells whose intersection
  point lies in the requested patch.
"""

from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass

# Standard Penrose pentagrid offsets: all 1/5, sum = 1 (singular). Produces
# a tiling with thick + thin rhombs and additional non-rhomb polygons at
# certain singular intersection points.
PENROSE_PENTAGRID_OFFSETS: tuple[float, float, float, float, float] = (
    0.2,
    0.2,
    0.2,
    0.2,
    0.2,
)

# Coincidence detection precision: intersections within this distance of
# each other are treated as the same point (i.e. 3+ lines meeting at one
# spot are grouped into one multigrid cell rather than emitted as several
# overlapping rhombi).
_COINCIDENCE_TOLERANCE = 1e-6


@dataclass(frozen=True)
class MultigridCell:
    """One polygon emitted by the multigrid dual construction.

    ``intersection_point`` is the point in the multigrid plane that the
    polygon is dual to. ``vertices`` lists the polygon's vertices in
    counter-clockwise order around its centroid.
    """

    intersection_point: tuple[float, float]
    vertices: tuple[tuple[float, float], ...]


def _line_normal(symmetry: int, family_index: int) -> tuple[float, float]:
    angle = 2.0 * math.pi * family_index / symmetry
    return (math.cos(angle), math.sin(angle))


def _line_intersection(
    symmetry: int,
    offsets: tuple[float, ...],
    family_i: int,
    line_index_i: int,
    family_j: int,
    line_index_j: int,
) -> tuple[float, float] | None:
    """Solve for the intersection of one line in family ``i`` with one line
    in family ``j``. Returns ``None`` if the lines are parallel (same
    family or zero determinant)."""
    if family_i == family_j:
        return None
    a, b = _line_normal(symmetry, family_i)
    c, d = _line_normal(symmetry, family_j)
    determinant = a * d - b * c
    if abs(determinant) < 1e-12:
        return None
    constant_i = offsets[family_i] + line_index_i
    constant_j = offsets[family_j] + line_index_j
    x = (constant_i * d - b * constant_j) / determinant
    y = (a * constant_j - constant_i * c) / determinant
    return (x, y)


def _line_index_range_in_patch(
    symmetry: int,
    offsets: tuple[float, ...],
    family_index: int,
    half_extent: float,
) -> range:
    """Range of line indices (k values) in family ``family_index`` whose
    line passes through the square patch ``[-half_extent, half_extent]^2``."""
    normal_x, normal_y = _line_normal(symmetry, family_index)
    # Maximum projection magnitude over the patch: |cos|*HE + |sin|*HE.
    max_projection = half_extent * (abs(normal_x) + abs(normal_y))
    offset = offsets[family_index]
    min_k = math.floor(-max_projection - offset) - 1
    max_k = math.ceil(max_projection - offset) + 1
    return range(min_k, max_k + 1)


def _de_bruijn_dual_vertex(
    point: tuple[float, float],
    symmetry: int,
    offsets: tuple[float, ...],
) -> tuple[float, float]:
    """The dual map: ``dual(p) = sum_i floor(e_i . p - O_i) * e_i``.

    The number of line families is ``len(offsets)``; ``symmetry`` only sets the
    angular period (each family ``i`` has normal direction ``2*pi*i/symmetry``).
    For Penrose ``len(offsets) == symmetry``; a dodecagonal grid uses six
    families at a 30-degree step (``len(offsets) == 6`` with ``symmetry == 12``).
    """
    px, py = point
    xd = 0.0
    yd = 0.0
    for i in range(len(offsets)):
        cos_i = math.cos(2.0 * math.pi * i / symmetry)
        sin_i = math.sin(2.0 * math.pi * i / symmetry)
        projection = px * cos_i + py * sin_i
        k = math.floor(projection - offsets[i])
        xd += k * cos_i
        yd += k * sin_i
    return (xd, yd)


def _dual_polygon_for_intersection(
    intersection_point: tuple[float, float],
    family_indices: tuple[int, ...],
    symmetry: int,
    offsets: tuple[float, ...],
    nudge_epsilon: float = 1e-3,
) -> tuple[tuple[float, float], ...]:
    """Construct the dual polygon at one intersection point (Pattern
    Collider's algorithm).

    ``family_indices`` are the line families passing through the
    intersection (each contributes one line); the resulting polygon has
    ``2 * len(family_indices)`` vertices in counter-clockwise order.
    """
    px, py = intersection_point

    # Each line through the intersection contributes two directional rays:
    # the line's normal direction and its reverse. Together these 2k rays
    # partition the neighbourhood of the intersection into 2k sectors.
    angles: list[float] = []
    for fam in family_indices:
        base_angle = 2.0 * math.pi * fam / symmetry
        angles.append(base_angle % (2.0 * math.pi))
        angles.append((base_angle + math.pi) % (2.0 * math.pi))
    angles.sort()
    # Drop duplicates (within float noise); collinear rays from coincident
    # families would otherwise produce zero-area sector slivers.
    deduplicated: list[float] = []
    for angle in angles:
        if deduplicated and abs(angle - deduplicated[-1]) < 1e-9:
            continue
        deduplicated.append(angle)
    angles = deduplicated

    # Step a small distance epsilon along each ray's perpendicular
    # direction; the midpoint of two consecutive offset points lies inside
    # the sector between those two rays.
    offset_points: list[tuple[float, float]] = []
    for angle in angles:
        offset_points.append(
            (
                px - nudge_epsilon * math.sin(angle),
                py + nudge_epsilon * math.cos(angle),
            )
        )

    median_points: list[tuple[float, float]] = []
    for i in range(len(offset_points)):
        a = offset_points[i]
        b = offset_points[(i + 1) % len(offset_points)]
        median_points.append(((a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0))

    # Each median lies in one sector and maps via the de Bruijn dual to one
    # vertex of the polygon. Sorting the rays counter-clockwise around the
    # intersection produces vertices that walk clockwise around the dual
    # polygon's centroid (the dual map reverses orientation), so reverse
    # the sequence to get CCW vertex order.
    dual_vertices = tuple(
        _de_bruijn_dual_vertex(median, symmetry, offsets) for median in median_points
    )
    return tuple(reversed(dual_vertices))


def _quantize(value: float, tolerance: float) -> int:
    return int(round(value / tolerance))


def build_multigrid_cells(
    half_extent: float,
    *,
    symmetry: int = 5,
    offsets: tuple[float, ...] = PENROSE_PENTAGRID_OFFSETS,
    coincidence_tolerance: float = _COINCIDENCE_TOLERANCE,
    nudge_epsilon: float = 1e-3,
) -> list[MultigridCell]:
    """Enumerate all multigrid cells whose intersection point lies inside
    ``[-half_extent, half_extent]^2``.

    Each unique intersection point in the multigrid plane (where two or
    more lines coincide) is emitted as exactly one ``MultigridCell``; the
    cell's polygon has ``2k`` vertices where ``k`` is the number of lines
    meeting at the intersection. Returned cells are sorted by intersection
    point for determinism.
    """
    family_count = len(offsets)
    if family_count < 2:
        raise ValueError(f"offsets must contain at least 2 families, got {family_count}.")
    if family_count > symmetry:
        raise ValueError(
            f"offsets length {family_count} cannot exceed symmetry={symmetry} "
            "(families would wrap past a full turn)."
        )

    # Intersection grouping: for each pair of line families (i, j) with
    # i < j, walk all line index pairs whose intersection might land in the
    # patch, and accumulate them into a quantised key -> [families] map. The
    # family count is ``len(offsets)``; ``symmetry`` only sets the angular step
    # (``2*pi*i/symmetry`` per family), so a dodecagonal grid uses six families
    # at a 30-degree step via ``symmetry=12`` with six offsets.
    families_at_point: dict[tuple[int, int], set[int]] = defaultdict(set)
    representative_point: dict[tuple[int, int], tuple[float, float]] = {}

    for family_i in range(family_count):
        index_range_i = _line_index_range_in_patch(symmetry, offsets, family_i, half_extent)
        for family_j in range(family_i + 1, family_count):
            index_range_j = _line_index_range_in_patch(symmetry, offsets, family_j, half_extent)
            for line_index_i in index_range_i:
                for line_index_j in index_range_j:
                    point = _line_intersection(
                        symmetry,
                        offsets,
                        family_i,
                        line_index_i,
                        family_j,
                        line_index_j,
                    )
                    if point is None:
                        continue
                    if abs(point[0]) > half_extent + 1.0 or abs(point[1]) > half_extent + 1.0:
                        continue
                    key = (
                        _quantize(point[0], coincidence_tolerance),
                        _quantize(point[1], coincidence_tolerance),
                    )
                    families_at_point[key].add(family_i)
                    families_at_point[key].add(family_j)
                    if key not in representative_point:
                        representative_point[key] = point

    cells: list[MultigridCell] = []
    for key, family_set in families_at_point.items():
        intersection_point = representative_point[key]
        if abs(intersection_point[0]) > half_extent or abs(intersection_point[1]) > half_extent:
            continue
        vertices = _dual_polygon_for_intersection(
            intersection_point,
            tuple(sorted(family_set)),
            symmetry,
            offsets,
            nudge_epsilon=nudge_epsilon,
        )
        cells.append(
            MultigridCell(
                intersection_point=intersection_point,
                vertices=vertices,
            )
        )

    cells.sort(key=lambda c: (c.intersection_point[0], c.intersection_point[1]))
    return cells


__all__ = [
    "MultigridCell",
    "PENROSE_PENTAGRID_OFFSETS",
    "build_multigrid_cells",
]
