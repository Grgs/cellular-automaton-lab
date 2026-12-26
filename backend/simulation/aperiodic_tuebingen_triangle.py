"""Generator for the Tuebingen triangle tiling of Baake, Kramer, Schlottmann, and Zeidler.

The two golden triangles: a thick one with two long sides around an angle of 36
degrees, and a thin one with two short sides along a long base. Long sides are the
golden mean, about 1.618, times the short ones. Both triangles are their own mirror
images, but the way they split is not, so each comes in a left- and a right-handed form.
The mirror image of a tile splits into the mirror images of its pieces.

Growing by the golden mean replaces a thick triangle by two thick ones and a thin one,
and a thin triangle by one of each. Pieces always meet along whole sides. Here growing
also gives the tiling half a turn: ``z**2 + z**3``, with z a turn by 72 degrees, is minus
the golden mean. A corner is the four whole numbers that count its steps along 1, z,
``z**2``, and ``z**3``, so everything stays exact until the final coordinates.

The seed is ten thick triangles around one corner, in an order of hands that occurs in
the tiling. Growing swaps the hands of those ten, and so does the half turn, so the seed
is there again after every step and each patch continues the one before.

Source: https://tilings.math.uni-bielefeld.de/substitution/tuebingen-triangle/
"""

from __future__ import annotations

import math
from typing import Any, NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    TUEBINGEN_THICK_KIND,
    TUEBINGEN_THIN_KIND,
    TUEBINGEN_TILE_FAMILY,
)
from backend.simulation.aperiodic_golden_triangles import triangle_record
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    patch_from_records,
)

Corner = tuple[int, int, int, int]

ORIGIN: Corner = (0, 0, 0, 0)
DIRECTIONS = 10
LEFT = "left"
RIGHT = "right"

_ROOT = math.sqrt(5)
# 1, z, z**2 and z**3, without cosines, whose last digit depends on the platform.
_STEPS = (
    complex(1, 0),
    complex((_ROOT - 1) / 4, math.sqrt((5 + _ROOT) / 8)),
    complex(-(_ROOT + 1) / 4, math.sqrt((5 - _ROOT) / 8)),
    complex(-(_ROOT + 1) / 4, -math.sqrt((5 - _ROOT) / 8)),
)


class Tile(NamedTuple):
    """A triangle, by one corner and the direction of a long side from there, in tenths of a turn.

    The triangle lies to the left of that side. The corner is the 36 degree one of a thick
    triangle, and the one of a thin triangle's two that has its base on the right.
    """

    kind: str
    hand: str
    direction: int
    corner: Corner


SEED: tuple[Tile, ...] = tuple(
    Tile(TUEBINGEN_THICK_KIND, hand, direction, ORIGIN)
    for direction, hand in enumerate(
        (LEFT, LEFT, RIGHT, LEFT, LEFT, RIGHT, RIGHT, LEFT, RIGHT, RIGHT)
    )
)


def _add(corner: Corner, other: Corner, times: int = 1) -> Corner:
    a, b, c, d = (x + times * y for x, y in zip(corner, other, strict=True))
    return (a, b, c, d)


def _turn(corner: Corner) -> Corner:
    """Multiply by z, using ``z**4 = -1 - z - z**2 - z**3``."""
    a, b, c, d = corner
    return (-d, a - d, b - d, c - d)


def _grow(corner: Corner) -> Corner:
    """Multiply by ``z**2 + z**3``, which is minus the golden mean."""
    twice = _turn(_turn(corner))
    return _add(twice, _turn(twice))


def _long_sides() -> tuple[Corner, ...]:
    sides = [(1, 0, 0, 0)]
    while len(sides) < DIRECTIONS:
        # Three turns by 72 degrees and half a turn make 36 degrees.
        sides.append(_add(ORIGIN, _turn(_turn(_turn(sides[-1]))), -1))
    return tuple(sides)


_LONG = _long_sides()
# A short side is the golden mean less one, times the long one.
_SHORT = tuple(_add(_add(ORIGIN, _grow(side), -1), side, -1) for side in _LONG)
_GROWN = tuple(_grow(side) for side in _LONG)


def substitute(tile: Tile) -> tuple[Tile, ...]:
    """Grow one tile by the golden mean, give it half a turn, and cut it into whole tiles."""
    corner = _grow(tile.corner)
    along = tile.direction
    after = (along + 1) % DIRECTIONS
    far = _add(corner, _GROWN[along])

    def thick(hand: str, turn: int, at: Corner) -> Tile:
        return Tile(TUEBINGEN_THICK_KIND, hand, (along + turn) % DIRECTIONS, at)

    def thin(hand: str, turn: int, at: Corner) -> Tile:
        return Tile(TUEBINGEN_THIN_KIND, hand, (along + turn) % DIRECTIONS, at)

    if tile.kind == TUEBINGEN_THICK_KIND:
        if tile.hand == LEFT:
            return (thick(RIGHT, 5, corner), thin(RIGHT, 9, far), thick(LEFT, 8, far))
        return (
            thick(LEFT, 5, corner),
            thin(LEFT, 7, _add(corner, _LONG[along], -1)),
            thick(RIGHT, 2, _add(corner, _GROWN[after])),
        )
    if tile.hand == LEFT:
        return (thin(LEFT, 1, _add(corner, _LONG[after], -1)), thick(LEFT, 9, far))
    return (thin(RIGHT, 9, far), thick(RIGHT, 5, corner))


def outline(tile: Tile) -> tuple[Corner, Corner, Corner]:
    """Return a tile's exact corners."""
    second = _LONG if tile.kind == TUEBINGEN_THICK_KIND else _SHORT
    return (
        tile.corner,
        _add(tile.corner, _LONG[tile.direction]),
        _add(tile.corner, second[(tile.direction + 1) % DIRECTIONS]),
    )


def position(corner: Corner) -> complex:
    return sum((count * step for count, step in zip(corner, _STEPS, strict=True)), 0j)


def _id_prefix(tile: Tile) -> str:
    return f"{tile.kind}:{tile.direction}"


def describe_splits() -> dict[str, Any]:
    """Return what decides, at any place, which tile is there.

    Every triangle is listed once for each hand and direction. Places count steps along
    1, z, ``z**2``, and ``z**3``, as in a tile's id.
    """
    tiles = [
        Tile(kind, hand, direction, ORIGIN)
        for kind in (TUEBINGEN_THICK_KIND, TUEBINGEN_THIN_KIND)
        for hand in (LEFT, RIGHT)
        for direction in range(DIRECTIONS)
    ]
    places = {tile: at for at, tile in enumerate(tiles)}

    def pieces(parts: tuple[Tile, ...]) -> list[list[int]]:
        return [[places[part._replace(corner=ORIGIN)], *part.corner] for part in parts]

    units: tuple[Corner, ...] = ((1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))
    return {
        "growth": [list(_grow(unit)) for unit in units],
        "directions": [[step.real, step.imag] for step in _STEPS],
        "tiles": [
            {
                "pieces": pieces(substitute(tile)),
                "shape": {
                    "prefix": _id_prefix(tile),
                    "kind": tile.kind,
                    "outline": [list(corner) for corner in outline(tile)],
                },
            }
            for tile in tiles
        ],
        "start": pieces(SEED),
    }


def _record(tile: Tile) -> PatchRecord:
    first, second, third = (position(corner) for corner in outline(tile))
    return triangle_record(
        cell_id=f"{_id_prefix(tile)}:{':'.join(map(str, tile.corner))}",
        kind=tile.kind,
        vertices=((first.real, first.imag), (second.real, second.imag), (third.real, third.imag)),
        tile_family=TUEBINGEN_TILE_FAMILY,
        orientation_token=str(tile.direction * 36),
        chirality_token=tile.hand,
    )


def build_tuebingen_triangle_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    tiles = SEED
    for _ in range(depth):
        tiles = tuple(piece for tile in tiles for piece in substitute(tile))
    return patch_from_records(depth, [_record(tile) for tile in tiles])
