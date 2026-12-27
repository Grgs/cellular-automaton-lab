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
sticking out. Growing it once gives the same group again, a quarter turn further and
moved. Turned and moved back after each growth, it is there again with the same
corners, and so is every tile that it grows into: each patch is a part of one endless
tiling, see ``describe_start``.

Source: https://tilings.math.uni-bielefeld.de/substitution/ammann-a3/
"""

from __future__ import annotations

import math
from typing import Any, NamedTuple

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
_ORIGIN: GoldenPoint = (_ZERO, _ZERO)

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
# Where the seed is again after growing once and turning back.
_SEED_MOVE: GoldenPoint = (_ZERO, (-5, -8))

# Every way a tile can lie, by its number in ``describe_splits``.
_LISTED = tuple(Tile(kind, turns, _ORIGIN) for kind in _OUTLINES for turns in range(4))
_NUMBERS = {tile: number for number, tile in enumerate(_LISTED)}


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


def _negative(point: GoldenPoint) -> GoldenPoint:
    (xa, xb), (ya, yb) = point
    return ((-xa, -xb), (-ya, -yb))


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


def position(point: GoldenPoint) -> tuple[float, float]:
    x, y = point
    return (_to_float(x), _to_float(y))


def _id_prefix(tile: Tile) -> str:
    return f"ammann-a3:{len(_OUTLINES[tile.kind])}:{tile.quarter_turns}"


def cell_id(tile: Tile) -> str:
    x, y = tile.shift
    return ":".join([_id_prefix(tile), *map(str, (*x, *y))])


def _turn_back(tile: Tile) -> Tile:
    """Turn a tile a quarter back about the origin."""
    return tile._replace(quarter_turns=(tile.quarter_turns - 1) % 4, shift=_turn(tile.shift, -1))


def _move_back(patch_depth: int) -> GoldenPoint:
    """Return what moves the next patch, turned back, over the patch of this depth."""
    move = _negative(_SEED_MOVE)
    for _ in range(patch_depth):
        move = _grow(move)
    return move


def _lay_back(tile: Tile, move: GoldenPoint) -> Tile:
    turned = _turn_back(tile)
    return turned._replace(shift=_move(turned.shift, move))


def _place(tile: Tile) -> list[int]:
    x, y = tile.shift
    return [_NUMBERS[tile._replace(shift=_ORIGIN)], *x, *y]


def describe_splits() -> dict[str, Any]:
    """Return how tiles split, for finding the tile at any place.

    Places are the four whole numbers of a point, as in an id. Each split also turns a
    quarter back, so that the seed lies as it did.
    """
    units: tuple[GoldenPoint, ...] = (
        (_P0, _ZERO),
        (_P1, _ZERO),
        (_ZERO, _P0),
        (_ZERO, _P1),
    )
    return {
        "growth": [[*x, *y] for x, y in (_turn(_grow(unit), -1) for unit in units)],
        "directions": [list(position(unit)) for unit in units],
        "tiles": [
            {
                "pieces": [_place(_turn_back(piece)) for piece in substitute(tile)],
                "shape": {
                    "prefix": _id_prefix(tile),
                    "kind": tile.kind,
                    "outline": [[*x, *y] for x, y in outline(tile)],
                },
            }
            for tile in _LISTED
        ],
    }


def middle_tile(patch_depth: int) -> Tile:
    """Return the tile of a patch that is one of its own pieces after growing.

    There is exactly one. Growing, turning, and moving back leaves one point in place,
    and its x and y have the square root of five below the line, so no side of any tile
    can go through it.
    """
    tiles = SEED
    for depth in range(patch_depth + 1):
        move = _move_back(depth)
        (tile,) = (
            tile for tile in tiles if tile in {_lay_back(piece, move) for piece in substitute(tile)}
        )
        tiles = substitute(tile)
    return tile


def describe_start(patch_depth: int) -> dict[str, Any]:
    """Return where the tiling lies of which the patch of this depth is a part.

    The seed's place after growing lies farther out in each patch, so each has its own
    shift.
    """
    x, y = _move_back(patch_depth)
    return {"start": [_place(middle_tile(patch_depth))], "shift": [*x, *y]}


def _record(tile: Tile) -> PatchRecord:
    vertices = tuple(rounded_point(position(corner)) for corner in outline(tile))
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
    return {
        "id": cell_id(tile),
        "kind": tile.kind,
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": vertices,
        "tile_family": AMMANN_A3_TILE_FAMILY,
        "orientation_token": str(tile.quarter_turns),
    }


def patch_tiles(patch_depth: int) -> tuple[Tile, ...]:
    tiles = SEED
    for _ in range(patch_depth):
        tiles = tuple(child for tile in tiles for child in substitute(tile))
    return tiles


def lay_over(tiles: tuple[Tile, ...], patch_depth: int, smaller_depth: int) -> tuple[Tile, ...]:
    """Turn and move a patch so that a smaller patch is a part of it."""
    for depth in range(patch_depth - 1, smaller_depth - 1, -1):
        move = _move_back(depth)
        tiles = tuple(_lay_back(tile, move) for tile in tiles)
    return tiles


def build_ammann_a3_patch(patch_depth: int, laid_over: int | None = None) -> AperiodicPatch:
    """Build the patch, or lay it over the smaller one of another depth, which it continues."""
    depth = max(0, int(patch_depth))
    tiles = patch_tiles(depth)
    if laid_over is not None:
        tiles = lay_over(tiles, depth, laid_over)
    # Corners often lie on the sides of other tiles.
    return patch_from_records(
        depth, [_record(tile) for tile in tiles], neighbor_mode="segment_overlap"
    )
