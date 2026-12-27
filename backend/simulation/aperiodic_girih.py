"""Generator for a substitution tiling of girih tiles by L. Andritz.

A bowtie, a long hexagon, and a decagon, all with sides of length 1 and corners at
multiples of 36 degrees. Growing by ``phi**2``, about 2.618, replaces them by whole
tiles:

- bowtie: two bowties and three hexagons;
- hexagon: two bowties, two hexagons, and one decagon;
- decagon: five bowties and six decagons.

The pieces have the area of the grown tile but not its outline: some stick out over
its sides and leave room for the pieces of its neighbors. Each piece belongs to one
grown tile, so none is listed twice.

The published rule marks a corner of each tile with a dot to show how it is turned.
Tiles are only turned, never mirrored. A corner is four whole numbers, its steps
along ``1, z, z**2, z**3`` where z turns by 36 degrees, so everything stays exact
until the final coordinates.

The seed is one decagon. Its middle piece is a decagon turned by half a turn, so a
patch contains the one two depths before.

Source: https://tilings.math.uni-bielefeld.de/substitution/bowtie-hexagon-10gon-1/
"""

from __future__ import annotations

import cmath
import math
from typing import NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    GIRIH_BOWTIE_KIND,
    GIRIH_DECAGON_KIND,
    GIRIH_HEXAGON_KIND,
    GIRIH_TILE_FAMILY,
)
from backend.simulation.aperiodic_split_loop import Placed, Shape, SplitRule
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

# The directions of a tile's sides, counterclockwise from its dotted corner.
_SIDES: dict[str, tuple[int, ...]] = {
    GIRIH_BOWTIE_KIND: (0, 9, 2, 5, 4, 7),
    GIRIH_HEXAGON_KIND: (0, 1, 4, 5, 6, 9),
    GIRIH_DECAGON_KIND: (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
}


class Tile(NamedTuple):
    """A tile: its dotted corner and how far it is turned, in steps of 36 degrees."""

    kind: str
    corner: Corner
    turn: int


_CHILDREN: dict[str, tuple[Tile, ...]] = {
    GIRIH_BOWTIE_KIND: (
        Tile(GIRIH_HEXAGON_KIND, (0, 1, 0, 0), 2),
        Tile(GIRIH_HEXAGON_KIND, (3, -1, 3, -2), 0),
        Tile(GIRIH_HEXAGON_KIND, (4, -1, 2, -2), 4),
        Tile(GIRIH_BOWTIE_KIND, (4, -1, 3, -2), 5),
        Tile(GIRIH_BOWTIE_KIND, (2, 0, 2, -1), 5),
    ),
    GIRIH_HEXAGON_KIND: (
        Tile(GIRIH_DECAGON_KIND, (1, 1, 1, 1), 5),
        Tile(GIRIH_HEXAGON_KIND, (1, 2, 1, 0), 9),
        Tile(GIRIH_HEXAGON_KIND, (-1, 1, -1, 2), 1),
        Tile(GIRIH_BOWTIE_KIND, (0, 0, 0, 1), 2),
        Tile(GIRIH_BOWTIE_KIND, (2, 1, 2, -1), 4),
    ),
    GIRIH_DECAGON_KIND: (
        Tile(GIRIH_DECAGON_KIND, (0, 3, 1, 3), 5),
        Tile(GIRIH_DECAGON_KIND, (2, 3, 2, 1), 5),
        Tile(GIRIH_DECAGON_KIND, (1, 4, 2, 4), 5),
        Tile(GIRIH_DECAGON_KIND, (-2, 4, 1, 5), 5),
        Tile(GIRIH_DECAGON_KIND, (-2, 3, -1, 4), 5),
        Tile(GIRIH_DECAGON_KIND, (1, 1, 1, 1), 5),
        Tile(GIRIH_BOWTIE_KIND, (2, 3, 2, 2), 6),
        Tile(GIRIH_BOWTIE_KIND, (2, 1, 2, -1), 4),
        Tile(GIRIH_BOWTIE_KIND, (0, 0, 0, 1), 2),
        Tile(GIRIH_BOWTIE_KIND, (-1, 3, 2, 4), 8),
        Tile(GIRIH_BOWTIE_KIND, (-3, 3, -1, 4), 0),
    ),
}

SEED: tuple[Tile, ...] = (Tile(GIRIH_DECAGON_KIND, _ORIGIN, 0),)


def _add(left: Corner, right: Corner) -> Corner:
    a, b, c, d = (x + y for x, y in zip(left, right, strict=True))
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
        )
        for child in _CHILDREN[tile.kind]
    )


def outline(tile: Tile) -> tuple[Corner, ...]:
    """Return a tile's exact corners."""
    corners = [tile.corner]
    for side in _SIDES[tile.kind][:-1]:
        corners.append(_add(corners[-1], _turn((1, 0, 0, 0), side + tile.turn)))
    return tuple(corners)


def position(corner: Corner) -> complex:
    return sum((count * step for count, step in zip(corner, _STEPS, strict=True)), 0j)


# The decagon's middle piece is a decagon again, half a turn further.
SPLITS = SplitRule(
    turns=_DIRECTIONS,
    growth=(_grow((1, 0, 0, 0)),),
    pieces={
        kind: tuple(Placed(child.kind, child.turn, child.corner) for child in children)
        for kind, children in _CHILDREN.items()
    },
    shapes={kind: (Shape(kind, kind, outline(Tile(kind, _ORIGIN, 0))),) for kind in _SIDES},
    loop=(0,),
    seed=lambda depth: (Placed(SEED[0].kind, SEED[0].turn, SEED[0].corner), depth),
    frame=lambda _depth: (1, False),
    named_by_steps=True,
)


def _record(tile: Tile) -> PatchRecord:
    points = [position(corner) for corner in outline(tile)]
    vertices = tuple(rounded_point((point.real, point.imag)) for point in points)
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
    a, b, c, d = tile.corner
    return {
        "id": f"{tile.kind}:{tile.turn}:{a}:{b}:{c}:{d}",
        "kind": tile.kind,
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": vertices,
        "tile_family": GIRIH_TILE_FAMILY,
        "orientation_token": str(tile.turn),
    }


def build_girih_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    tiles = SEED
    for _ in range(depth):
        tiles = tuple(child for tile in tiles for child in substitute(tile))
    return patch_from_records(depth, [_record(tile) for tile in tiles])
