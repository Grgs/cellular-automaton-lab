"""Generator for the Equithirds substitution tiling (Bill Kalahurka).

Two triangles of equal area: an equilateral one, and an isosceles one with angles
of 120, 30, and 30 degrees. Growing by sqrt(3) cuts each into three:

- the equilateral triangle into three obtuse ones that meet at its center;
- the obtuse triangle into an equilateral one between two obtuse ones, by
  cutting its long side in thirds.

Both triangles are mirror-symmetric, so the rule has no hidden choice of
orientation. Corners are Eisenstein integers ``a + b*w`` with ``w`` a cube root
of unity, and one step of growth is a multiplication by ``2 + w``, whose length
is sqrt(3). Everything stays in whole numbers until the final coordinates.

The seed is the star of twelve obtuse triangles around one corner. It occurs in
the tiling and grows into a larger star around the same corner, so each patch
continues the one before.

Source: https://tilings.math.uni-bielefeld.de/substitution/equithirds/
"""

from __future__ import annotations

import math
from typing import Any

from backend.simulation.aperiodic_family_manifest import (
    EQUITHIRDS_EQUILATERAL_KIND,
    EQUITHIRDS_OBTUSE_KIND,
    EQUITHIRDS_TILE_FAMILY,
)
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Eisenstein = tuple[int, int]
# The obtuse triangle lists its 120-degree corner first.
Triangle = tuple[str, tuple[Eisenstein, Eisenstein, Eisenstein]]

_HALF_SQRT_3 = math.sqrt(3) / 2
_ID_PREFIX = "equithirds"
_UNITS: tuple[Eisenstein, ...] = ((1, 0), (1, 1), (0, 1), (-1, 0), (-1, -1), (0, -1))


def _add(left: Eisenstein, right: Eisenstein) -> Eisenstein:
    return (left[0] + right[0], left[1] + right[1])


def _subtract(left: Eisenstein, right: Eisenstein) -> Eisenstein:
    return (left[0] - right[0], left[1] - right[1])


def _grow(point: Eisenstein) -> Eisenstein:
    """Multiply by ``2 + w``, using ``w*w = -1 - w``."""
    a, b = point
    return (2 * a - b, a + b)


def _third(point: Eisenstein) -> Eisenstein:
    if point[0] % 3 or point[1] % 3:
        raise ValueError(f"{point} is not divisible by three.")
    return (point[0] // 3, point[1] // 3)


def seed_star() -> tuple[Triangle, ...]:
    """Return the twelve obtuse triangles around the origin."""
    origin = (0, 0)
    star: list[Triangle] = []
    for index, apex in enumerate(_UNITS):
        for beside in (_UNITS[index - 1], _UNITS[(index + 1) % 6]):
            star.append((EQUITHIRDS_OBTUSE_KIND, (apex, origin, _add(apex, beside))))
    return tuple(star)


def substitute(triangle: Triangle) -> tuple[Triangle, ...]:
    """Grow one triangle by sqrt(3) and cut it into three."""
    kind, corners = triangle
    first, second, third = (_grow(corner) for corner in corners)
    if kind == EQUITHIRDS_EQUILATERAL_KIND:
        middle = _third(_add(_add(first, second), third))
        return (
            (EQUITHIRDS_OBTUSE_KIND, (middle, first, second)),
            (EQUITHIRDS_OBTUSE_KIND, (middle, second, third)),
            (EQUITHIRDS_OBTUSE_KIND, (middle, third, first)),
        )
    step = _third(_subtract(third, second))
    near, far = _add(second, step), _subtract(third, step)
    return (
        (EQUITHIRDS_OBTUSE_KIND, (near, first, second)),
        (EQUITHIRDS_EQUILATERAL_KIND, (first, near, far)),
        (EQUITHIRDS_OBTUSE_KIND, (far, third, first)),
    )


def position(point: Eisenstein) -> tuple[float, float]:
    a, b = point
    return (a - b / 2, b * _HALF_SQRT_3)


def _place(triangle: Triangle) -> Eisenstein:
    """Three times the centroid: a whole-number position no other triangle has."""
    first, second, third = triangle[1]
    return _add(_add(first, second), third)


def _shape(triangle: Triangle) -> tuple[str, tuple[Eisenstein, ...]]:
    """Return the kind, and the corners counterclockwise around the centroid.

    Corners are in thirds of a step, like the centroid. Triangles that differ only in
    where they lie, or in the order of their corners, have the same shape.
    """
    kind, corners = triangle
    a, b = _place(triangle)
    around = [(3 * corner[0] - a, 3 * corner[1] - b) for corner in corners]

    def angle(corner: Eisenstein) -> float:
        x, y = position(corner)
        return math.atan2(y, x)

    return kind, tuple(sorted(around, key=angle))


def describe_splits() -> dict[str, Any]:
    """Return what decides, at any place, which tile is there.

    Each triangle is listed once for every way it can be turned. A place is three times
    a centroid, so its steps are a third as long as those between corners.
    """
    start = seed_star()
    # One triangle of each shape, wherever it lies.
    examples = {_shape(triangle): triangle for triangle in start}
    waiting = list(examples.values())
    while waiting:
        for piece in substitute(waiting.pop()):
            if _shape(piece) not in examples:
                examples[_shape(piece)] = piece
                waiting.append(piece)
    numbers = {shape: number for number, shape in enumerate(examples)}

    def pieces(parts: tuple[Triangle, ...], middle: Eisenstein) -> list[list[int]]:
        return [[numbers[_shape(part)], *_subtract(_place(part), middle)] for part in parts]

    units: tuple[Eisenstein, ...] = ((1, 0), (0, 1))
    return {
        "growth": [list(_grow(unit)) for unit in units],
        "directions": [[axis / 3 for axis in position(unit)] for unit in units],
        "tiles": [
            {
                "pieces": pieces(substitute(triangle), _grow(_place(triangle))),
                "shape": {
                    "prefix": _ID_PREFIX,
                    "kind": kind,
                    "outline": [list(corner) for corner in outline],
                },
            }
            for (kind, outline), triangle in examples.items()
        ],
        "start": pieces(start, (0, 0)),
    }


def _record(triangle: Triangle) -> PatchRecord:
    kind, corners = triangle
    center_a, center_b = _place(triangle)
    points = tuple(rounded_point(position(corner)) for corner in corners)
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in points))
    return {
        "id": f"{_ID_PREFIX}:{center_a}:{center_b}",
        "kind": kind,
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": points,
        "tile_family": EQUITHIRDS_TILE_FAMILY,
    }


def build_equithirds_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    triangles = seed_star()
    for _ in range(depth):
        triangles = tuple(child for triangle in triangles for child in substitute(triangle))
    return patch_from_records(depth, [_record(triangle) for triangle in triangles])
