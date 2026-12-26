"""Generator for Ammann's A2 substitution tiling, also called the Ammann chair.

Two L-shaped tiles of the same shape, the large one ``r = sqrt(phi)`` times the small
one, where phi is the golden ratio. Growing by r turns a small tile into a large one,
and cuts a large tile into one of each. It can be cut in only one way.

Every side is a power of r. At any one step all lengths along x are odd powers and all
lengths along y even ones, and growing swaps the two. The patch is therefore mirrored
along with every step, which keeps x and y as they are. A point is then ``(x, y)``,
standing for ``(r*x, y)``, where each number is a pair ``(a, b)`` that stands for
``a + b*phi``. Everything stays exact until the final coordinates.

The seed is four small tiles around one corner. The group occurs in the tiling and is
there again after three steps, which are one patch depth, so each patch continues the
one before.

Source: https://tilings.math.uni-bielefeld.de/substitution/ammann-chair/
"""

from __future__ import annotations

import math
from typing import Any, NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A2_LARGE_KIND,
    AMMANN_A2_SMALL_KIND,
    AMMANN_A2_TILE_FAMILY,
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

STEPS_PER_DEPTH = 3

_PHI = (1 + math.sqrt(5)) / 2
_ROOT_PHI = math.sqrt(_PHI)
_ZERO: Golden = (0, 0)
_P0: Golden = (1, 0)
_P1: Golden = (0, 1)
_P2: Golden = (1, 1)
_P3: Golden = (1, 2)
ORIGIN: GoldenPoint = (_ZERO, _ZERO)

_OUTLINES: dict[str, tuple[GoldenPoint, ...]] = {
    AMMANN_A2_SMALL_KIND: (
        (_ZERO, _ZERO),
        (_P1, _ZERO),
        (_P1, _P1),
        (_P0, _P1),
        (_P0, _P2),
        (_ZERO, _P2),
    ),
    AMMANN_A2_LARGE_KIND: (
        (_ZERO, _ZERO),
        (_P2, _ZERO),
        (_P2, _P1),
        (_P1, _P1),
        (_P1, _P2),
        (_ZERO, _P2),
    ),
}


class Tile(NamedTuple):
    """A tile's kind, the way it points from its outer corner, and that corner."""

    kind: str
    x_sign: int
    y_sign: int
    corner: GoldenPoint


SEED: tuple[Tile, ...] = tuple(
    Tile(AMMANN_A2_SMALL_KIND, x_sign, y_sign, ORIGIN) for x_sign in (1, -1) for y_sign in (1, -1)
)


def _shift(value: Golden, sign: int, by: Golden) -> Golden:
    return (value[0] + sign * by[0], value[1] + sign * by[1])


def _grow(point: GoldenPoint) -> GoldenPoint:
    """Move a point as growing by the root of phi does, with x and y swapped."""
    (xa, xb), y = point
    return y, (xb, xa + xb)


def substitute(tile: Tile) -> tuple[Tile, ...]:
    """Grow one tile by the root of phi, swap x and y, and cut it into whole tiles."""
    grown_x, grown_y = _grow(tile.corner)
    x_sign, y_sign = tile.y_sign, tile.x_sign
    if tile.kind == AMMANN_A2_SMALL_KIND:
        return (Tile(AMMANN_A2_LARGE_KIND, x_sign, y_sign, (grown_x, grown_y)),)
    return (
        Tile(AMMANN_A2_SMALL_KIND, x_sign, -y_sign, (grown_x, _shift(grown_y, y_sign, _P3))),
        Tile(AMMANN_A2_LARGE_KIND, -x_sign, y_sign, (_shift(grown_x, x_sign, _P2), grown_y)),
    )


def outline(tile: Tile) -> tuple[GoldenPoint, ...]:
    """Return a tile's exact corners, counterclockwise."""
    x, y = tile.corner
    corners = tuple(
        (_shift(x, tile.x_sign, dx), _shift(y, tile.y_sign, dy)) for dx, dy in _OUTLINES[tile.kind]
    )
    return corners if tile.x_sign == tile.y_sign else corners[::-1]


def position(point: GoldenPoint) -> tuple[float, float]:
    (xa, xb), (ya, yb) = point
    return ((xa + xb * _PHI) * _ROOT_PHI, ya + yb * _PHI)


def _split(tiles: tuple[Tile, ...], steps: int) -> tuple[Tile, ...]:
    for _ in range(steps):
        tiles = tuple(piece for tile in tiles for piece in substitute(tile))
    return tiles


def tiles_at_depth(depth: int) -> tuple[Tile, ...]:
    return _split(SEED, depth * STEPS_PER_DEPTH)


def _quarter(tile: Tile) -> int:
    """Return 0 to 3: the quarter of the plane, seen from the outer corner, that it is in."""
    return {(1, 1): 0, (-1, 1): 1, (-1, -1): 2, (1, -1): 3}[tile.x_sign, tile.y_sign]


def describe_splits() -> dict[str, Any]:
    """Return what decides, at any place, which tile is there.

    Each tile is listed once for every way it can point. One split is a whole patch depth,
    after which the seed is there again. Places are the four whole numbers of a point.
    """
    tiles = [
        Tile(kind, x_sign, y_sign, ORIGIN)
        for kind in _OUTLINES
        for x_sign in (1, -1)
        for y_sign in (1, -1)
    ]
    places = {tile: at for at, tile in enumerate(tiles)}

    def growth(point: GoldenPoint) -> list[int]:
        for _ in range(STEPS_PER_DEPTH):
            point = _grow(point)
        return [*point[0], *point[1]]

    def pieces(parts: tuple[Tile, ...]) -> list[list[int]]:
        return [
            [places[part._replace(corner=ORIGIN)], *part.corner[0], *part.corner[1]]
            for part in parts
        ]

    units: tuple[GoldenPoint, ...] = ((_P0, _ZERO), (_P1, _ZERO), (_ZERO, _P0), (_ZERO, _P1))
    return {
        "growth": [growth(unit) for unit in units],
        "directions": [list(position(unit)) for unit in units],
        "tiles": [
            {
                "pieces": pieces(_split((tile,), STEPS_PER_DEPTH)),
                "shape": {
                    "prefix": f"{tile.kind}:{_quarter(tile)}",
                    "kind": tile.kind,
                    "outline": [[*x, *y] for x, y in outline(tile)],
                },
            }
            for tile in tiles
        ],
        "start": pieces(SEED),
    }


def _record(tile: Tile) -> PatchRecord:
    vertices = tuple(rounded_point(position(corner)) for corner in outline(tile))
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
    (xa, xb), (ya, yb) = tile.corner
    quarter = _quarter(tile)
    return {
        "id": f"{tile.kind}:{quarter}:{xa}:{xb}:{ya}:{yb}",
        "kind": tile.kind,
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": vertices,
        "tile_family": AMMANN_A2_TILE_FAMILY,
        "orientation_token": str(quarter),
    }


def build_ammann_a2_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    # Corners often lie on the sides of other tiles.
    return patch_from_records(
        depth,
        [_record(tile) for tile in tiles_at_depth(depth)],
        neighbor_mode="segment_overlap",
    )
