"""Generator for Danzer's 7-fold substitution tiling.

Three triangles whose angles are multiples of a seventh of a half turn: a scalene
one (1, 2, 4), a slim one (1, 3, 3), and a wide one (2, 2, 3). Every side is the
sine of one, two, or three sevenths of a half turn, scaled so that the shortest
is 1. Growing by ``1 + 2*cos(pi/7)``, about 2.802, cuts them into whole tiles:

- scalene: three scalene, one slim, two wide;
- slim: three scalene, four slim, one wide;
- wide: five scalene, three slim, three wide.

The slim and wide triangles are symmetric, but their pieces are not, so every tile
also has a hand: 1 as listed below, or -1 mirrored. The published rule shows the
hands as arrows along the sides. Two tiles that share a side agree on its arrow,
and a grown side is always cut the same way along its arrow.

A corner is six whole numbers, its steps along ``1, z, ..., z**5`` where z turns by
a seventh of a half turn, so everything stays exact until the final coordinates.

The seed is fourteen slim triangles around one corner, with hands as they occur in
the tiling. It looks 14-fold symmetric, but the hands are not. Growing swaps them all,
and so does half a turn. Turned by that after each step, the star is there again, and so
is every tile around it: each patch is the middle of one endless tiling, see
``describe_start``.

Source: https://tilings.math.uni-bielefeld.de/substitution/danzers-7-fold-original/
"""

from __future__ import annotations

import cmath
import math
from typing import Any, NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    DANZER_7_FOLD_SCALENE_KIND,
    DANZER_7_FOLD_SLIM_KIND,
    DANZER_7_FOLD_TILE_FAMILY,
    DANZER_7_FOLD_WIDE_KIND,
)
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Corner = tuple[int, int, int, int, int, int]

_ORIGIN: Corner = (0, 0, 0, 0, 0, 0)
_DIRECTIONS = 14
_STEPS = tuple(cmath.exp(1j * math.pi * power / 7) for power in range(6))

# Lengths, as sums of unit steps in these directions.
_SHORT = (0,)
_MIDDLE = (1, -1)
_LONG = (0, 2, -2)
_GROWTH = (0, 1, -1)

# The two sides that leave a tile's first corner: length, and turn from its direction.
_SIDES: dict[str, tuple[tuple[tuple[int, ...], int], tuple[tuple[int, ...], int]]] = {
    DANZER_7_FOLD_SCALENE_KIND: ((_LONG, 0), (_MIDDLE, 1)),
    DANZER_7_FOLD_SLIM_KIND: ((_LONG, 0), (_LONG, 1)),
    DANZER_7_FOLD_WIDE_KIND: ((_MIDDLE, 0), (_MIDDLE, 3)),
}

# The arrows along a tile's sides, between corners numbered as in ``outline``.
ARROWS: dict[str, tuple[tuple[int, int], ...]] = {
    DANZER_7_FOLD_SCALENE_KIND: ((0, 2), (2, 1), (1, 0)),
    DANZER_7_FOLD_SLIM_KIND: ((0, 1), (0, 2), (2, 1)),
    DANZER_7_FOLD_WIDE_KIND: ((0, 1), (1, 2), (2, 0)),
}


class Tile(NamedTuple):
    """A triangle: its first corner, the direction of its first side, and its hand."""

    kind: str
    corner: Corner
    direction: int
    hand: int


_CHILDREN: dict[str, tuple[Tile, ...]] = {
    DANZER_7_FOLD_SCALENE_KIND: (
        Tile(DANZER_7_FOLD_SCALENE_KIND, (2, 0, 2, -1, 1, -2), 6, 1),
        Tile(DANZER_7_FOLD_SCALENE_KIND, (2, 0, 2, -1, 1, -2), 3, 1),
        Tile(DANZER_7_FOLD_SCALENE_KIND, (2, 0, 2, -1, 1, -2), 0, 1),
        Tile(DANZER_7_FOLD_SLIM_KIND, (0, 0, 0, 0, 0, 0), 1, -1),
        Tile(DANZER_7_FOLD_WIDE_KIND, (2, 0, 2, 0, 1, -1), 8, 1),
        Tile(DANZER_7_FOLD_WIDE_KIND, (3, 0, 3, -1, 1, -2), 5, 1),
    ),
    DANZER_7_FOLD_SLIM_KIND: (
        Tile(DANZER_7_FOLD_SCALENE_KIND, (1, 0, 1, 0, 1, -1), 0, 1),
        Tile(DANZER_7_FOLD_SCALENE_KIND, (2, 0, 2, 0, 1, -2), 13, 1),
        Tile(DANZER_7_FOLD_SCALENE_KIND, (1, 0, 1, 0, 0, -1), 1, -1),
        Tile(DANZER_7_FOLD_SLIM_KIND, (3, 0, 3, 0, 2, -2), 9, -1),
        Tile(DANZER_7_FOLD_SLIM_KIND, (3, 0, 3, -1, 1, -3), 6, 1),
        Tile(DANZER_7_FOLD_SLIM_KIND, (2, 0, 2, 0, 1, -2), 7, 1),
        Tile(DANZER_7_FOLD_SLIM_KIND, (0, 0, 0, 0, 0, 0), 1, -1),
        Tile(DANZER_7_FOLD_WIDE_KIND, (3, 0, 3, -1, 2, -3), 4, 1),
    ),
    DANZER_7_FOLD_WIDE_KIND: (
        Tile(DANZER_7_FOLD_SCALENE_KIND, (1, 0, 1, 0, 1, -1), 8, -1),
        Tile(DANZER_7_FOLD_SCALENE_KIND, (1, 0, 1, 0, 1, -1), 5, -1),
        Tile(DANZER_7_FOLD_SCALENE_KIND, (2, 0, 2, 0, 1, -1), 6, -1),
        Tile(DANZER_7_FOLD_SCALENE_KIND, (2, 0, 2, 0, 1, -1), 9, -1),
        Tile(DANZER_7_FOLD_SCALENE_KIND, (2, 0, 2, 0, 1, -1), 12, -1),
        Tile(DANZER_7_FOLD_SLIM_KIND, (0, 0, 0, 0, 0, 0), 0, 1),
        Tile(DANZER_7_FOLD_SLIM_KIND, (0, 1, 1, 2, 1, 1), 10, 1),
        Tile(DANZER_7_FOLD_SLIM_KIND, (0, 1, 1, 2, 1, 1), 11, 1),
        Tile(DANZER_7_FOLD_WIDE_KIND, (0, 0, 0, 1, 0, 0), 3, -1),
        Tile(DANZER_7_FOLD_WIDE_KIND, (1, 0, 1, 0, 1, -1), 4, -1),
        Tile(DANZER_7_FOLD_WIDE_KIND, (2, 0, 2, -1, 1, -2), 7, -1),
    ),
}

# The hands around the star, in order of direction.
_STAR = "-+-++-++-+--+-"
SEED: tuple[Tile, ...] = tuple(
    Tile(DANZER_7_FOLD_SLIM_KIND, _ORIGIN, direction, 1)
    if hand == "+"
    else Tile(DANZER_7_FOLD_SLIM_KIND, _ORIGIN, (direction + 1) % _DIRECTIONS, -1)
    for direction, hand in enumerate(_STAR)
)

_HALF_TURN = 7
# Every way a tile can lie, by its number in ``describe_splits``.
_LISTED = tuple(
    Tile(kind, _ORIGIN, direction, hand)
    for kind in _CHILDREN
    for hand in (1, -1)
    for direction in range(_DIRECTIONS)
)
_NUMBERS = {tile: number for number, tile in enumerate(_LISTED)}


def _add(left: Corner, right: Corner) -> Corner:
    a, b, c, d, e, f = (x + y for x, y in zip(left, right, strict=True))
    return (a, b, c, d, e, f)


def _turn(corner: Corner, sevenths: int) -> Corner:
    """Multiply by a power of z, using ``z**6 = z**5 - z**4 + z**3 - z**2 + z - 1``."""
    for _ in range(sevenths % _DIRECTIONS):
        a, b, c, d, e, f = corner
        corner = (-f, a + f, b - f, c + f, d - f, e + f)
    return corner


def _mirror(corner: Corner) -> Corner:
    mirrored = _ORIGIN
    for power, count in enumerate(corner):
        mirrored = _add(mirrored, _turn((count, 0, 0, 0, 0, 0), -power))
    return mirrored


def _stretch(corner: Corner, length: tuple[int, ...]) -> Corner:
    stretched = _ORIGIN
    for sevenths in length:
        stretched = _add(stretched, _turn(corner, sevenths))
    return stretched


def _place_in(corner: Corner, tile: Tile) -> Corner:
    return _turn(corner if tile.hand == 1 else _mirror(corner), tile.direction)


def substitute(tile: Tile) -> tuple[Tile, ...]:
    """Grow one tile by ``1 + 2*cos(pi/7)`` and cut it into whole tiles."""
    origin = _stretch(tile.corner, _GROWTH)
    return tuple(
        Tile(
            child.kind,
            _add(origin, _place_in(child.corner, tile)),
            (tile.direction + tile.hand * child.direction) % _DIRECTIONS,
            tile.hand * child.hand,
        )
        for child in _CHILDREN[tile.kind]
    )


def outline(tile: Tile) -> tuple[Corner, Corner, Corner]:
    """Return a tile's exact corners."""
    first, second = (
        _add(tile.corner, _turn(_stretch((1, 0, 0, 0, 0, 0), length), direction))
        for length, direction in (
            (length, tile.direction + tile.hand * turn) for length, turn in _SIDES[tile.kind]
        )
    )
    return (tile.corner, first, second)


def _counterclockwise(tile: Tile) -> tuple[Corner, ...]:
    corners = outline(tile)
    return corners if tile.hand == 1 else corners[::-1]


def position(corner: Corner) -> complex:
    return sum((count * step for count, step in zip(corner, _STEPS, strict=True)), 0j)


def _id_prefix(tile: Tile) -> str:
    return f"{tile.kind}:{'p' if tile.hand == 1 else 'm'}{tile.direction}"


def cell_id(tile: Tile) -> str:
    return ":".join([_id_prefix(tile), *map(str, tile.corner)])


def half_turn(tile: Tile) -> Tile:
    """Turn a tile about the middle of the star."""
    return tile._replace(
        corner=_turn(tile.corner, _HALF_TURN),
        direction=(tile.direction + _HALF_TURN) % _DIRECTIONS,
    )


def _place(tile: Tile) -> list[int]:
    return [_NUMBERS[tile._replace(corner=_ORIGIN)], *tile.corner]


def describe_splits() -> dict[str, Any]:
    """Return how tiles split, for finding the tile at any place.

    Places count steps to a tile's first corner, as in its id. Each split also gives half
    a turn, so that the star is there again.
    """
    units = (tuple(int(at == power) for at in range(6)) for power in range(6))
    return {
        "growth": [
            list(_turn(_stretch((a, b, c, d, e, f), _GROWTH), _HALF_TURN))
            for a, b, c, d, e, f in units
        ],
        "directions": [[step.real, step.imag] for step in _STEPS],
        "tiles": [
            {
                "pieces": [_place(half_turn(piece)) for piece in substitute(tile)],
                "shape": {
                    "prefix": _id_prefix(tile),
                    "kind": tile.kind,
                    "outline": [list(corner) for corner in _counterclockwise(tile)],
                },
            }
            for tile in _LISTED
        ],
    }


def describe_start(patch_depth: int) -> dict[str, Any]:
    """Return the star in the middle of the patch of this depth.

    Patches grow without the half turns, so after an odd number of steps it lies the
    other way around.
    """
    return {"start": [_place(half_turn(tile) if patch_depth % 2 else tile) for tile in SEED]}


def _record(tile: Tile) -> PatchRecord:
    points = [position(corner) for corner in _counterclockwise(tile)]
    vertices = tuple(rounded_point((point.real, point.imag)) for point in points)
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
    return {
        "id": cell_id(tile),
        "kind": tile.kind,
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": vertices,
        "tile_family": DANZER_7_FOLD_TILE_FAMILY,
        "orientation_token": str(tile.direction),
        "chirality_token": "left" if tile.hand == 1 else "right",
    }


def patch_tiles(patch_depth: int) -> tuple[Tile, ...]:
    tiles = SEED
    for _ in range(patch_depth):
        tiles = tuple(child for tile in tiles for child in substitute(tile))
    return tiles


def lay_over(tiles: tuple[Tile, ...], patch_depth: int, smaller_depth: int) -> tuple[Tile, ...]:
    """Turn a patch so that its middle star is that of a smaller patch."""
    if (patch_depth - smaller_depth) % 2 == 0:
        return tiles
    return tuple(half_turn(tile) for tile in tiles)


def build_danzer_7_fold_patch(patch_depth: int, laid_over: int | None = None) -> AperiodicPatch:
    """Build the patch, or lay it over the smaller one of another depth, which it continues."""
    depth = max(0, int(patch_depth))
    tiles = patch_tiles(depth)
    if laid_over is not None:
        tiles = lay_over(tiles, depth, laid_over)
    return patch_from_records(depth, [_record(tile) for tile in tiles])
