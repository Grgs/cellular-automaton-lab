"""Generator for Penrose's first tiling, P1: pentagons, stars, boats, and diamonds.

All tiles have sides of length 1 and corners at multiples of 36 degrees. Growing by
``phi**2``, about 2.618, replaces them by whole tiles:

- pentagon: six pentagons, with a diamond on none, one, or two of its sides;
- star: five pentagons, one star, and five boats;
- boat: three pentagons, one star, and three boats;
- diamond: one pentagon, one star, and one boat.

Where two pentagons share a side, growth leaves a gap for one diamond, and one of the
two pentagons adds it. So there are three kinds of pentagon, told apart by the sides
on which they add one: none, one, or two that do not meet. The published rule draws
all three. Which kind each new pentagon is follows from every shared side needing
exactly one owner:

- the middle one of the six adds none, so each of the five around it owns their side;
- at the ends of a side with a diamond, those pentagons also own the side they share
  with the next grown pentagon;
- a pentagon from a star, boat, or diamond owns both sides it shares with grown
  pentagons, since a pentagon adds nothing toward those tiles.

A diamond looks the same turned half around, but one end grows a star and the other a
boat. The star end faces the pentagon that added it. Turned the other way it would
still leave no gaps, but the tiling would no longer be Penrose's.

A corner is four whole numbers, its steps along ``1, z, z**2, z**3`` where z turns by
36 degrees, so everything stays exact until the final coordinates.

The seed is one star, with a star in the middle of every patch. Growing moves that star
and turns it by three steps. Turned and moved back after each growth, it is there again
with the same corners, and so is every tile around it: each patch is the middle of one
endless tiling, see ``describe_start``.

Source: https://tilings.math.uni-bielefeld.de/substitution/penrose-pentagon-boat-star/
"""

from __future__ import annotations

import cmath
import math
from typing import Any, NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    P1_BOAT_KIND,
    P1_DIAMOND_KIND,
    P1_PENTAGON_KIND,
    P1_STAR_KIND,
    PENROSE_P1_TILE_FAMILY,
)
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Corner = tuple[int, int, int, int]

_ORIGIN: Corner = (0, 0, 0, 0)
_DIRECTIONS = 10
_STEPS = tuple(cmath.exp(1j * math.pi * power / 5) for power in range(4))

# The directions of a tile's sides, counterclockwise from its first corner.
_SIDES: dict[str, tuple[int, ...]] = {
    P1_PENTAGON_KIND: (0, 2, 4, 6, 8),
    P1_STAR_KIND: (0, 4, 2, 6, 4, 8, 6, 0, 8, 2),
    P1_BOAT_KIND: (0, 1, 5, 3, 7, 5, 9),
    P1_DIAMOND_KIND: (0, 1, 5, 6),
}


class Tile(NamedTuple):
    """A tile: its first corner, how far it is turned, in steps of 36 degrees, and for a
    pentagon how many sides it adds a diamond on when it grows."""

    kind: str
    corner: Corner
    turn: int
    diamonds: int = 0


def _pentagon(corner: Corner, turn: int, diamonds: int) -> Tile:
    return Tile(P1_PENTAGON_KIND, corner, turn, diamonds)


# What each grown tile becomes, with the diamonds its pentagons add.
_CHILDREN: dict[tuple[str, int], tuple[Tile, ...]] = {
    (P1_PENTAGON_KIND, 0): (
        _pentagon((1, 0, 1, 0), 1, 0),
        _pentagon((0, 1, 1, 1), 0, 1),
        _pentagon((0, 1, 0, 1), 2, 1),
        _pentagon((1, 0, 1, 0), 4, 1),
        _pentagon((1, 1, 1, 0), 6, 1),
        _pentagon((1, 1, 1, 1), 8, 1),
    ),
    (P1_PENTAGON_KIND, 1): (
        _pentagon((1, 0, 1, 0), 1, 0),
        _pentagon((0, 1, 1, 1), 0, 1),
        _pentagon((0, 1, 0, 1), 2, 1),
        _pentagon((1, 1, 1, 1), 8, 1),
        _pentagon((1, 0, 0, 0), 2, 2),
        _pentagon((1, 0, 1, 0), 8, 2),
        Tile(P1_DIAMOND_KIND, (1, 0, 0, -1), 2),
    ),
    (P1_PENTAGON_KIND, 2): (
        _pentagon((1, 0, 1, 0), 1, 0),
        _pentagon((0, 1, 1, 1), 0, 1),
        _pentagon((-1, 1, 0, 1), 0, 2),
        _pentagon((1, 1, 1, 0), 0, 2),
        _pentagon((2, 0, 2, -1), 4, 2),
        _pentagon((0, 1, 0, 1), 6, 2),
        Tile(P1_DIAMOND_KIND, (-1, 0, 0, 1), 0),
        Tile(P1_DIAMOND_KIND, (3, 0, 2, -1), 4),
    ),
    (P1_STAR_KIND, 0): (
        _pentagon((-1, 0, -1, 0), 0, 2),
        _pentagon((1, 0, 0, 0), 2, 2),
        _pentagon((0, 1, 1, 1), 4, 2),
        _pentagon((-2, 2, -1, 3), 6, 2),
        _pentagon((-2, 0, -1, 2), 8, 2),
        Tile(P1_STAR_KIND, (-1, 1, 0, 1), 3),
        Tile(P1_BOAT_KIND, (-2, 1, -1, 3), 1),
        Tile(P1_BOAT_KIND, (-2, 0, -1, 1), 3),
        Tile(P1_BOAT_KIND, (0, 0, -1, 0), 5),
        Tile(P1_BOAT_KIND, (1, 0, 1, 0), 7),
        Tile(P1_BOAT_KIND, (-1, 2, 0, 2), 9),
    ),
    (P1_BOAT_KIND, 0): (
        _pentagon((2, 1, 1, -1), 3, 2),
        _pentagon((1, 1, 1, 1), 5, 2),
        _pentagon((-1, 1, 0, 1), 7, 2),
        Tile(P1_STAR_KIND, (0, 1, 0, 0), 6),
        Tile(P1_BOAT_KIND, (0, 1, 1, 1), 0),
        Tile(P1_BOAT_KIND, (-1, 1, -1, 1), 2),
        Tile(P1_BOAT_KIND, (2, 1, 1, 0), 8),
    ),
    (P1_DIAMOND_KIND, 0): (
        _pentagon((1, 0, 1, 0), 8, 2),
        Tile(P1_STAR_KIND, (2, 1, 2, -1), 3),
        Tile(P1_BOAT_KIND, (1, 0, 1, -1), 3),
    ),
}

SEED: tuple[Tile, ...] = (Tile(P1_STAR_KIND, _ORIGIN, 0),)

# How far a star is turned from the one it grew from.
_STAR_TURN = 3
# Every way a tile can lie, by its number in ``describe_splits``.
_LISTED = tuple(
    Tile(kind, _ORIGIN, turn, diamonds)
    for kind, diamonds in _CHILDREN
    for turn in range(_DIRECTIONS)
)
_NUMBERS = {tile: number for number, tile in enumerate(_LISTED)}


def _add(left: Corner, right: Corner) -> Corner:
    a, b, c, d = (x + y for x, y in zip(left, right, strict=True))
    return (a, b, c, d)


def _subtract(left: Corner, right: Corner) -> Corner:
    a, b, c, d = (x - y for x, y in zip(left, right, strict=True))
    return (a, b, c, d)


def _turn(corner: Corner, steps: int) -> Corner:
    """Multiply by a power of z, using ``z**4 = z**3 - z**2 + z - 1``."""
    for _ in range(steps % _DIRECTIONS):
        a, b, c, d = corner
        corner = (-d, a + d, b - d, c + d)
    return corner


def _grow(corner: Corner) -> Corner:
    """Multiply by ``phi**2 = 1 + z + 1/z``."""
    return _add(corner, _add(_turn(corner, 1), _turn(corner, -1)))


def substitute(tile: Tile) -> tuple[Tile, ...]:
    """Grow one tile by ``phi**2`` and replace it by whole tiles."""
    origin = _grow(tile.corner)
    return tuple(
        Tile(
            child.kind,
            _add(origin, _turn(child.corner, tile.turn)),
            (tile.turn + child.turn) % _DIRECTIONS,
            child.diamonds,
        )
        for child in _CHILDREN[tile.kind, tile.diamonds]
    )


def outline(tile: Tile) -> tuple[Corner, ...]:
    """Return a tile's exact corners."""
    corners = [tile.corner]
    for side in _SIDES[tile.kind][:-1]:
        corners.append(_add(corners[-1], _turn((1, 0, 0, 0), side + tile.turn)))
    return tuple(corners)


def position(corner: Corner) -> complex:
    return sum((count * step for count, step in zip(corner, _STEPS, strict=True)), 0j)


def _id_prefix(tile: Tile) -> str:
    return f"{tile.kind}:{tile.turn}"


def cell_id(tile: Tile) -> str:
    return ":".join([_id_prefix(tile), *map(str, tile.corner)])


def _turn_tile(tile: Tile, steps: int) -> Tile:
    """Turn a tile about the origin."""
    return tile._replace(corner=_turn(tile.corner, steps), turn=(tile.turn + steps) % _DIRECTIONS)


def _split(tile: Tile) -> tuple[Tile, ...]:
    """Grow and replace a tile, and turn back, so that a star's own star lies as it did."""
    return tuple(_turn_tile(child, -_STAR_TURN) for child in substitute(tile))


def _star_in(tiles: tuple[Tile, ...]) -> Tile:
    return next(tile for tile in tiles if tile.kind == P1_STAR_KIND)


def middle_star(patch_depth: int) -> Tile:
    """Return the star in the middle of a patch."""
    star = SEED[0]
    for _ in range(patch_depth):
        star = _star_in(substitute(star))
    return star


def _place(tile: Tile) -> list[int]:
    return [_NUMBERS[tile._replace(corner=_ORIGIN)], *tile.corner]


def describe_splits() -> dict[str, Any]:
    """Return how tiles split, for finding the tile at any place.

    Places count steps to a tile's first corner, as in its id.
    """
    return {
        "growth": [
            list(_turn(_grow(unit), -_STAR_TURN))
            for unit in ((1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))
        ],
        "directions": [[step.real, step.imag] for step in _STEPS],
        "tiles": [
            {
                "pieces": [_place(piece) for piece in _split(tile)],
                "shape": {
                    "prefix": _id_prefix(tile),
                    "kind": tile.kind,
                    "outline": [list(corner) for corner in outline(tile)],
                },
            }
            for tile in _LISTED
        ],
    }


def describe_start(patch_depth: int) -> dict[str, Any]:
    """Return where the tiling lies of which the patch of this depth is the middle.

    The middle star lies elsewhere in each patch, so each has its own shift, which moves
    that star back to its place after it has grown.
    """
    star = middle_star(patch_depth)
    return {
        "start": [_place(star)],
        "shift": list(_subtract(star.corner, _star_in(_split(star)).corner)),
    }


def _record(tile: Tile) -> PatchRecord:
    points = [position(corner) for corner in outline(tile)]
    vertices = tuple(rounded_point((point.real, point.imag)) for point in points)
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
    return {
        "id": cell_id(tile),
        "kind": tile.kind,
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": vertices,
        "tile_family": PENROSE_P1_TILE_FAMILY,
        "orientation_token": str(tile.turn),
    }


def patch_tiles(patch_depth: int) -> tuple[Tile, ...]:
    tiles = SEED
    for _ in range(patch_depth):
        tiles = tuple(child for tile in tiles for child in substitute(tile))
    return tiles


def lay_over(tiles: tuple[Tile, ...], patch_depth: int, smaller_depth: int) -> tuple[Tile, ...]:
    """Turn and move a patch so that its middle star is that of a smaller patch."""
    steps = _STAR_TURN * (smaller_depth - patch_depth)
    star = _turn_tile(middle_star(patch_depth), steps)
    move = _subtract(middle_star(smaller_depth).corner, star.corner)
    turned = (_turn_tile(tile, steps) for tile in tiles)
    return tuple(tile._replace(corner=_add(tile.corner, move)) for tile in turned)


def build_penrose_p1_patch(patch_depth: int, laid_over: int | None = None) -> AperiodicPatch:
    """Build the patch, or lay it over the smaller one of another depth, which it continues."""
    depth = max(0, int(patch_depth))
    tiles = patch_tiles(depth)
    if laid_over is not None:
        tiles = lay_over(tiles, depth, laid_over)
    return patch_from_records(depth, [_record(tile) for tile in tiles])
