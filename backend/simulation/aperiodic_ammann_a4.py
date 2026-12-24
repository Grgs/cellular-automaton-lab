"""Generator for Ammann's A4 substitution tiling.

Local changes turn any A4 tiling into an Ammann-Beenker tiling, and back.

Two right-angled tiles with six and eight corners. Every side is 1, sqrt(2),
1 + sqrt(2), or 2 + sqrt(2). Growing by 1 + sqrt(2) cuts them into whole tiles:

- six corners: three with six corners and two with eight;
- eight corners: four with six corners and three with eight.

Each grown tile can be cut into those pieces in only one way, which is the one in
the published picture. The eight-corner tile has mirror symmetry and its pieces
keep it, so its shape alone decides how it is cut. Numbers are pairs ``(a, b)``
that stand for ``a + b*sqrt(2)``, so everything stays exact until the final
coordinates.

The seed is four eight-corner tiles around one corner. The group occurs in the
tiling, and growing it gives the same group in the middle, so each patch
continues the one before.

Source: https://tilings.math.uni-bielefeld.de/substitution/ammann-a4/
"""

from __future__ import annotations

import math
from typing import NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A4_EIGHT_CORNER_KIND,
    AMMANN_A4_SIX_CORNER_KIND,
    AMMANN_A4_TILE_FAMILY,
)
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Silver = tuple[int, int]
SilverPoint = tuple[Silver, Silver]

_ROOT_2 = math.sqrt(2)
# The narrow width of the six-corner tile becomes one unit in the finished patch.
_UNIT = 1 + _ROOT_2
_ZERO: Silver = (0, 0)
_ONE: Silver = (1, 0)
_ROOT: Silver = (0, 1)
_MIDDLE: Silver = (1, 1)
_LONG: Silver = (2, 1)

_OUTLINES: dict[str, tuple[SilverPoint, ...]] = {
    AMMANN_A4_SIX_CORNER_KIND: (
        (_ZERO, _ZERO),
        (_MIDDLE, _ZERO),
        (_MIDDLE, _LONG),
        (_ROOT, _LONG),
        (_ROOT, _MIDDLE),
        (_ZERO, _MIDDLE),
    ),
    AMMANN_A4_EIGHT_CORNER_KIND: (
        (_ZERO, _ZERO),
        (_MIDDLE, _ZERO),
        (_MIDDLE, _ONE),
        (_LONG, _ONE),
        (_LONG, _LONG),
        (_ONE, _LONG),
        (_ONE, _MIDDLE),
        (_ZERO, _MIDDLE),
    ),
}


class Tile(NamedTuple):
    """A tile's kind and place: mirrored left to right if asked, turned, then moved."""

    kind: str
    mirrored: bool
    quarter_turns: int
    shift: SilverPoint


_CHILDREN: dict[str, tuple[Tile, ...]] = {
    AMMANN_A4_SIX_CORNER_KIND: (
        Tile(AMMANN_A4_EIGHT_CORNER_KIND, False, 0, (_ZERO, _ZERO)),
        Tile(AMMANN_A4_EIGHT_CORNER_KIND, False, 1, ((3, 2), (1, 1))),
        Tile(AMMANN_A4_SIX_CORNER_KIND, True, 1, ((3, 2), (1, 1))),
        Tile(AMMANN_A4_SIX_CORNER_KIND, False, 2, ((1, 1), (3, 2))),
        Tile(AMMANN_A4_SIX_CORNER_KIND, True, 2, ((2, 1), (4, 3))),
    ),
    AMMANN_A4_EIGHT_CORNER_KIND: (
        Tile(AMMANN_A4_EIGHT_CORNER_KIND, False, 0, (_ZERO, _ZERO)),
        Tile(AMMANN_A4_EIGHT_CORNER_KIND, False, 1, ((3, 2), (1, 1))),
        Tile(AMMANN_A4_EIGHT_CORNER_KIND, False, 0, ((2, 2), (2, 2))),
        Tile(AMMANN_A4_SIX_CORNER_KIND, True, 1, ((3, 2), (1, 1))),
        Tile(AMMANN_A4_SIX_CORNER_KIND, False, 2, ((1, 1), (3, 2))),
        Tile(AMMANN_A4_SIX_CORNER_KIND, False, 0, ((3, 2), (1, 1))),
        Tile(AMMANN_A4_SIX_CORNER_KIND, True, 3, ((1, 1), (3, 2))),
    ),
}

SEED: tuple[Tile, ...] = tuple(
    Tile(AMMANN_A4_EIGHT_CORNER_KIND, False, quarter_turns, (_ZERO, _ZERO))
    for quarter_turns in range(4)
)


def _add(left: Silver, right: Silver) -> Silver:
    return (left[0] + right[0], left[1] + right[1])


def _grow(point: SilverPoint) -> SilverPoint:
    """Multiply by ``1 + sqrt(2)``."""
    (xa, xb), (ya, yb) = point
    return ((xa + 2 * xb, xa + xb), (ya + 2 * yb, ya + yb))


def _place(point: SilverPoint, mirrored: bool, quarter_turns: int) -> SilverPoint:
    x, y = point
    if mirrored:
        x = (-x[0], -x[1])
    for _ in range(quarter_turns % 4):
        x, y = (-y[0], -y[1]), x
    return (x, y)


def _move(point: SilverPoint, shift: SilverPoint) -> SilverPoint:
    return (_add(point[0], shift[0]), _add(point[1], shift[1]))


def substitute(tile: Tile) -> tuple[Tile, ...]:
    """Grow one tile by ``1 + sqrt(2)`` and cut it into whole tiles."""
    # A mirrored parent turns its children the other way.
    direction = -1 if tile.mirrored else 1
    return tuple(
        Tile(
            child.kind,
            tile.mirrored != child.mirrored,
            (tile.quarter_turns + direction * child.quarter_turns) % 4,
            _move(_place(child.shift, tile.mirrored, tile.quarter_turns), _grow(tile.shift)),
        )
        for child in _CHILDREN[tile.kind]
    )


def outline(tile: Tile) -> tuple[SilverPoint, ...]:
    """Return a tile's exact corners."""
    return tuple(
        _move(_place(corner, tile.mirrored, tile.quarter_turns), tile.shift)
        for corner in _OUTLINES[tile.kind]
    )


def _to_float(value: Silver) -> float:
    return (value[0] + value[1] * _ROOT_2) / _UNIT


def _record(tile: Tile) -> PatchRecord:
    vertices = tuple(rounded_point((_to_float(x), _to_float(y))) for x, y in outline(tile))
    if tile.mirrored:
        vertices = tuple(reversed(vertices))
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
    (xa, xb), (ya, yb) = tile.shift
    hand = "m" if tile.mirrored else "p"
    record: PatchRecord = {
        "id": f"ammann-a4:{len(vertices)}:{hand}{tile.quarter_turns}:{xa}:{xb}:{ya}:{yb}",
        "kind": tile.kind,
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": vertices,
        "tile_family": AMMANN_A4_TILE_FAMILY,
    }
    if tile.kind == AMMANN_A4_SIX_CORNER_KIND:
        record["orientation_token"] = str(tile.quarter_turns)
        record["chirality_token"] = "right" if tile.mirrored else "left"
    else:
        # Symmetric, so it only ever stands in two ways.
        record["orientation_token"] = str((tile.quarter_turns + tile.mirrored) % 2)
    return record


def build_ammann_a4_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    tiles = SEED
    for _ in range(depth):
        tiles = tuple(child for tile in tiles for child in substitute(tile))
    # Corners often lie on the sides of other tiles.
    return patch_from_records(
        depth, [_record(tile) for tile in tiles], neighbor_mode="segment_overlap"
    )
