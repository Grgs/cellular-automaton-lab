"""Generator for the Conch substitution tiling of Arnoux, Furukado, Harriss, and Ito.

Six parallelograms whose sides point along 1, L, L**2, and L**3, where L is the
complex number near ``-0.727 + 0.934i`` with ``L**4 = L - 1``. Multiplying by L
turns the tiling and grows it by about 1.184. It takes each side to the next one,
and takes the longest side to ``-1`` followed by L. Each grown tile becomes the
one or two tiles that its new sides sweep out:

- a tile without the longest side becomes the next tile in line;
- a tile with it becomes the tiles along ``-1`` and L, or only the first when the
  other side has itself become L.

A side always becomes the same path, so grown neighbors still meet exactly. A
corner is the four whole numbers that count its steps along the sides, so
everything stays exact until the final coordinates.

The seed is the three tiles around one corner that are still there after every
step, so each patch continues the one before. One step adds only about 40% more
tiles, so a patch depth takes three.

Source: https://tilings.math.uni-bielefeld.de/substitution/conch/
"""

from __future__ import annotations

from typing import Any, NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    CONCH_SIDES_1_2_KIND,
    CONCH_SIDES_1_3_KIND,
    CONCH_SIDES_1_4_KIND,
    CONCH_SIDES_2_3_KIND,
    CONCH_SIDES_2_4_KIND,
    CONCH_SIDES_3_4_KIND,
    CONCH_TILE_FAMILY,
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

GROWTH = complex(-0.7271360844911968, 0.9340992894605294)
STEPS_PER_DEPTH = 3
_SIDES = tuple(GROWTH**power for power in range(4))
_LONGEST = 3

_KINDS: dict[tuple[int, int], str] = {
    (0, 1): CONCH_SIDES_1_2_KIND,
    (0, 2): CONCH_SIDES_1_3_KIND,
    (0, 3): CONCH_SIDES_1_4_KIND,
    (1, 2): CONCH_SIDES_2_3_KIND,
    (1, 3): CONCH_SIDES_2_4_KIND,
    (2, 3): CONCH_SIDES_3_4_KIND,
}


class Tile(NamedTuple):
    """A parallelogram: its two sides, shortest first, and the corner they start from."""

    first: int
    second: int
    corner: Corner


SEED: tuple[Tile, ...] = (
    Tile(1, 2, (0, -1, -1, 0)),
    Tile(1, 3, (0, -1, 0, -1)),
    Tile(2, 3, (0, 0, -1, -1)),
)


def _along(corner: Corner, side: int, steps: int = 1) -> Corner:
    a, b, c, d = (count + steps * (index == side) for index, count in enumerate(corner))
    return (a, b, c, d)


def _grow(corner: Corner) -> Corner:
    """Multiply by L, using ``L**4 = L - 1``."""
    a, b, c, d = corner
    return (-d, a + d, b, c)


def substitute(tile: Tile) -> tuple[Tile, ...]:
    """Grow one tile by L and cut it into whole tiles."""
    corner = _grow(tile.corner)
    side = tile.first + 1
    if tile.second != _LONGEST:
        return (Tile(side, tile.second + 1, corner),)
    # The longest side is now the path -1 and then L.
    corner = _along(corner, 0, -1)
    if side == 1:
        return (Tile(0, 1, corner),)
    return (Tile(0, side, corner), Tile(1, side, corner))


def _split(tiles: tuple[Tile, ...]) -> tuple[Tile, ...]:
    """Take the steps that make up one patch depth."""
    for _ in range(STEPS_PER_DEPTH):
        tiles = tuple(child for tile in tiles for child in substitute(tile))
    return tiles


def outline(tile: Tile) -> tuple[Corner, ...]:
    """Return a tile's exact corners."""
    beside = _along(tile.corner, tile.first)
    return (
        tile.corner,
        beside,
        _along(beside, tile.second),
        _along(tile.corner, tile.second),
    )


def position(corner: Corner) -> complex:
    return sum((count * side for count, side in zip(corner, _SIDES, strict=True)), 0j)


def _id_prefix(tile: Tile) -> str:
    return f"conch:{tile.first + 1}{tile.second + 1}"


def describe_splits() -> dict[str, Any]:
    """Return what decides, at any place, which tile is there.

    One split is one patch depth: with a split for each step, there would be three times
    as many to go through for every tile. Places count steps along the four sides, as in
    a tile's id.
    """
    origin: Corner = (0, 0, 0, 0)
    tiles = [Tile(first, second, origin) for first, second in _KINDS]
    places = {tile: at for at, tile in enumerate(tiles)}

    def pieces(parts: tuple[Tile, ...]) -> list[list[int]]:
        return [[places[part._replace(corner=origin)], *part.corner] for part in parts]

    growth = [_along(origin, side) for side in range(len(_SIDES))]
    for _ in range(STEPS_PER_DEPTH):
        growth = [_grow(steps) for steps in growth]
    return {
        "growth": [list(steps) for steps in growth],
        "directions": [[side.real, side.imag] for side in _SIDES],
        "tiles": [
            {
                "pieces": pieces(_split((tile,))),
                "shape": {
                    "prefix": _id_prefix(tile),
                    "kind": _KINDS[tile.first, tile.second],
                    "outline": [list(corner) for corner in outline(tile)],
                },
            }
            for tile in tiles
        ],
        "start": pieces(SEED),
    }


def _record(tile: Tile) -> PatchRecord:
    points = [position(corner) for corner in outline(tile)]
    vertices = tuple(rounded_point((point.real, point.imag)) for point in points)
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
    a, b, c, d = tile.corner
    return {
        "id": f"{_id_prefix(tile)}:{a}:{b}:{c}:{d}",
        "kind": _KINDS[tile.first, tile.second],
        "center": rounded_point((centroid.x, centroid.y)),
        "vertices": vertices,
        "tile_family": CONCH_TILE_FAMILY,
    }


def build_conch_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    tiles = SEED
    for _ in range(depth):
        tiles = _split(tiles)
    return patch_from_records(depth, [_record(tile) for tile in tiles])
