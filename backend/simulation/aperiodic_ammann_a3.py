"""Generator for Ammann's A3 substitution tiling.

Three right-angled tiles with six, eight, and ten corners. Every side is a power
of the golden ratio, from 1 to phi**4, or a sum of two. Growing by phi cuts them
into whole tiles:

- six corners: one with six corners and one with eight;
- eight corners: three with six corners and one with ten;
- ten corners: two with six corners and one with ten.

No tile is symmetric, and each grown tile can be cut into those pieces in only
one way, which is the one in the published picture. Numbers are pairs ``(a, b)``
that stand for ``a + b*phi``, so everything stays exact until the final
coordinates.

The seed is five tiles that cover an exact square, with part of the fifth
sticking out. The group occurs in the tiling, so it grows into larger pieces of
the tiling.

Source: https://tilings.math.uni-bielefeld.de/substitution/ammann-a3/
"""

from __future__ import annotations

import math
from typing import NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A3_EIGHT_CORNER_KIND,
    AMMANN_A3_SIX_CORNER_KIND,
    AMMANN_A3_TEN_CORNER_KIND,
    AMMANN_A3_TILE_FAMILY,
)
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Golden = tuple[int, int]
GoldenPoint = tuple[Golden, Golden]

_PHI = (1 + math.sqrt(5)) / 2
# phi**2, the length that becomes one unit in the finished patch.
_UNIT = _PHI**2
_ZERO: Golden = (0, 0)
_P0: Golden = (1, 0)
_P1: Golden = (0, 1)
_P2: Golden = (1, 1)
_P3: Golden = (1, 2)
_P4: Golden = (2, 3)
_DOUBLE_P3: Golden = (2, 4)
_P3_PLUS_P1: Golden = (1, 3)
_MINUS_P0: Golden = (-1, 0)

_OUTLINES: dict[str, tuple[GoldenPoint, ...]] = {
    AMMANN_A3_SIX_CORNER_KIND: (
        (_ZERO, _ZERO),
        (_P4, _ZERO),
        (_P4, _P3),
        (_P2, _P3),
        (_P2, _P2),
        (_ZERO, _P2),
    ),
    AMMANN_A3_EIGHT_CORNER_KIND: (
        (_ZERO, _ZERO),
        (_DOUBLE_P3, _ZERO),
        (_DOUBLE_P3, _P2),
        (_P4, _P2),
        (_P4, _P4),
        (_P3, _P4),
        (_P3, _P3),
        (_ZERO, _P3),
    ),
    AMMANN_A3_TEN_CORNER_KIND: (
        (_ZERO, _ZERO),
        (_P3_PLUS_P1, _ZERO),
        (_P3_PLUS_P1, _P2),
        (_P3, _P2),
        (_P3, _P4),
        (_P1, _P4),
        (_P1, _P3),
        (_MINUS_P0, _P3),
        (_MINUS_P0, _P2),
        (_ZERO, _P2),
    ),
}


class Tile(NamedTuple):
    """A tile's kind and place: turned, then moved. The rule never mirrors a tile."""

    kind: str
    quarter_turns: int
    shift: GoldenPoint


_CHILDREN: dict[str, tuple[Tile, ...]] = {
    AMMANN_A3_SIX_CORNER_KIND: (
        Tile(AMMANN_A3_SIX_CORNER_KIND, 1, ((3, 5), _ZERO)),
        Tile(AMMANN_A3_EIGHT_CORNER_KIND, 0, (_ZERO, _ZERO)),
    ),
    AMMANN_A3_EIGHT_CORNER_KIND: (
        Tile(AMMANN_A3_SIX_CORNER_KIND, 0, ((2, 3), _ZERO)),
        Tile(AMMANN_A3_SIX_CORNER_KIND, 1, ((3, 5), (1, 2))),
        Tile(AMMANN_A3_SIX_CORNER_KIND, 3, (_ZERO, (2, 3))),
        Tile(AMMANN_A3_TEN_CORNER_KIND, 2, ((2, 4), (2, 3))),
    ),
    AMMANN_A3_TEN_CORNER_KIND: (
        Tile(AMMANN_A3_SIX_CORNER_KIND, 0, ((1, 1), _ZERO)),
        Tile(AMMANN_A3_SIX_CORNER_KIND, 1, ((2, 3), (1, 2))),
        Tile(AMMANN_A3_TEN_CORNER_KIND, 2, ((1, 2), (2, 3))),
    ),
}

SEED: tuple[Tile, ...] = (
    Tile(AMMANN_A3_SIX_CORNER_KIND, 0, ((1, 2), (2, 3))),
    Tile(AMMANN_A3_SIX_CORNER_KIND, 1, ((3, 5), _ZERO)),
    Tile(AMMANN_A3_SIX_CORNER_KIND, 3, (_ZERO, (3, 5))),
    Tile(AMMANN_A3_EIGHT_CORNER_KIND, 0, (_ZERO, _ZERO)),
    Tile(AMMANN_A3_TEN_CORNER_KIND, 1, ((2, 3), (3, 4))),
)


def _add(left: Golden, right: Golden) -> Golden:
    return (left[0] + right[0], left[1] + right[1])


def _grow(point: GoldenPoint) -> GoldenPoint:
    """Multiply by phi, using ``phi*phi = 1 + phi``."""
    (xa, xb), (ya, yb) = point
    return ((xb, xa + xb), (yb, ya + yb))


def _turn(point: GoldenPoint, quarter_turns: int) -> GoldenPoint:
    x, y = point
    for _ in range(quarter_turns % 4):
        x, y = (-y[0], -y[1]), x
    return (x, y)


def _move(point: GoldenPoint, shift: GoldenPoint) -> GoldenPoint:
    return (_add(point[0], shift[0]), _add(point[1], shift[1]))


def substitute(tile: Tile) -> tuple[Tile, ...]:
    """Grow one tile by phi and cut it into whole tiles."""
    return tuple(
        Tile(
            child.kind,
            (tile.quarter_turns + child.quarter_turns) % 4,
            _move(_turn(child.shift, tile.quarter_turns), _grow(tile.shift)),
        )
        for child in _CHILDREN[tile.kind]
    )


def outline(tile: Tile) -> tuple[GoldenPoint, ...]:
    """Return a tile's exact corners."""
    return tuple(
        _move(_turn(corner, tile.quarter_turns), tile.shift) for corner in _OUTLINES[tile.kind]
    )


def _to_float(value: Golden) -> float:
    return (value[0] + value[1] * _PHI) / _UNIT


def _record(tile: Tile) -> PatchRecord:
    vertices = tuple(rounded_point((_to_float(x), _to_float(y))) for x, y in outline(tile))
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
    (xa, xb), (ya, yb) = tile.shift
    corners = len(vertices)
    return {
        "id": f"ammann-a3:{corners}:{tile.quarter_turns}:{xa}:{xb}:{ya}:{yb}",
        "kind": tile.kind,
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": vertices,
        "tile_family": AMMANN_A3_TILE_FAMILY,
        "orientation_token": str(tile.quarter_turns),
    }


def build_ammann_a3_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    tiles = SEED
    for _ in range(depth):
        tiles = tuple(child for tile in tiles for child in substitute(tile))
    # Corners often lie on the sides of other tiles.
    return patch_from_records(
        depth, [_record(tile) for tile in tiles], neighbor_mode="segment_overlap"
    )
