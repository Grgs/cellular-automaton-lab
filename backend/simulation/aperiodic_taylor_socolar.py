"""Generator for Taylor's half-hexagon tiling, whose hexagons are the Socolar-Taylor tiles.

One hexagonal tile and its mirror image force a tiling that never repeats. Cut every
hexagon in half, and the halves follow a substitution: each doubles in size and becomes
four halves. Without marks they are all alike. The published rule tells apart seven
letters, A to G, an upper and a lower half of each, and the two hands. A cell's kind is
its hand: both halves of a hexagon have the same one, and where the left- and right-handed
hexagons lie is all that is needed to recover the marks of the tile.

Each half here lies to the left of its long side, whatever its letter, so all are cut
alike. The mirror image of a half splits into the mirror images of its pieces, so the
table below lists left-handed halves only. A place is the two whole numbers that count
steps along 0 and 60 degrees, one side of a hexagon long, so everything stays exact until
the final coordinates.

The seed is a hexagon of letter C. A half always has the same half of a C in the middle of
its long side, so that hexagon is there again after every step and each patch continues
the one before.

Sources:
- Baake, Gaehler, and Grimm 2012, Figure 7, https://arxiv.org/abs/1210.3967
- Socolar and Taylor 2012, https://arxiv.org/abs/1009.1419
"""

from __future__ import annotations

import math
from typing import Any, NamedTuple

from backend.simulation.aperiodic_family_manifest import (
    TAYLOR_HALF_HEX_LEFT_KIND,
    TAYLOR_HALF_HEX_RIGHT_KIND,
)
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Place = tuple[int, int]

ORIGIN: Place = (0, 0)
DIRECTIONS = 6
UPPER = "upper"
LOWER = "lower"
LEFT = "left"
RIGHT = "right"

_KINDS = {LEFT: TAYLOR_HALF_HEX_LEFT_KIND, RIGHT: TAYLOR_HALF_HEX_RIGHT_KIND}
_HALVES = {"+": UPPER, "-": LOWER}
_HANDS = {"L": LEFT, "R": RIGHT}
_OTHER_HAND = {LEFT: RIGHT, RIGHT: LEFT}

# What a left-handed half becomes: the pieces along its long side, its left, its top, and
# its right. Each is a letter, + for an upper or - for a lower half, and the hand.
_RULE = """
    A+  C+L G-R D-L G-L
    A-  C-L A-R D-R A-L
    B+  C+L G-R F-L B+R
    B-  C-L G+L F-R A-L
    C+  C+L F+L E+R F+R
    C-  C-L D+L E+L D+R
    D+  C+L B-R D-L B-L
    D-  C-L A+L E-R A+R
    E+  C+L B+L E-L B+R
    E-  C-L G+L E-R G+R
    F+  C+L B-R F-L B+R
    F-  C-L G+L E-R A+R
    G+  C+L G-R D-L B-L
    G-  C-L A+L F-R A-L
"""


class Tile(NamedTuple):
    """Half a hexagon, to the left of its long side, whose middle is its place."""

    letter: str
    half: str
    hand: str
    direction: int
    place: Place


def _turn(place: Place, times: int) -> Place:
    """Turn by 60 degrees at a time, which takes the first step to the second."""
    a, b = place
    for _ in range(times % DIRECTIONS):
        a, b = -b, a + b
    return a, b


def _read_rule() -> dict[tuple[str, str], list[tuple[str, str, str]]]:
    rows = (line.split() for line in _RULE.strip().splitlines())
    return {
        (name[0], _HALVES[name[1]]): [
            (piece[0], _HALVES[piece[1]], _HANDS[piece[2]]) for piece in pieces
        ]
        for name, *pieces in rows
    }


_PIECES = _read_rule()
# Where the four pieces lie in a half that has just doubled: the direction and the middle
# of their long sides, in the order of the table.
_SLOTS: tuple[tuple[int, Place], ...] = ((0, ORIGIN), (4, (-2, 1)), (3, (-1, 2)), (2, (1, 1)))
_OUTLINE: tuple[Place, ...] = ((1, 0), (0, 1), (-1, 1), (-1, 0))

SEED: tuple[Tile, ...] = (
    Tile("C", UPPER, LEFT, 0, ORIGIN),
    Tile("C", LOWER, LEFT, 3, ORIGIN),
)


def substitute(tile: Tile) -> tuple[Tile, ...]:
    """Double one half in size and cut it into four."""
    pieces = _PIECES[tile.letter, tile.half]
    if tile.hand == RIGHT:
        middle, left, top, right = pieces
        pieces = [
            (letter, half, _OTHER_HAND[hand]) for letter, half, hand in (middle, right, top, left)
        ]
    a, b = tile.place
    found = []
    for (letter, half, hand), (turn, slot) in zip(pieces, _SLOTS, strict=True):
        x, y = _turn(slot, tile.direction)
        direction = (tile.direction + turn) % DIRECTIONS
        found.append(Tile(letter, half, hand, direction, (2 * a + x, 2 * b + y)))
    return tuple(found)


def outline(tile: Tile) -> tuple[Place, ...]:
    """Return a tile's exact corners."""
    a, b = tile.place
    return tuple((a + x, b + y) for x, y in (_turn(own, tile.direction) for own in _OUTLINE))


def _position(place: Place) -> tuple[float, float]:
    a, b = place
    return a + b / 2, b * math.sqrt(3) / 2


def _id_prefix(tile: Tile) -> str:
    # No hand, letter or half: no two tiles lie at one place in the same direction.
    return f"taylor:{tile.direction}"


def describe_splits() -> dict[str, Any]:
    """Return what decides, at any place, which tile is there.

    Every half is listed once for each hand and direction. Places count steps along 0 and
    60 degrees, as in a tile's id.
    """
    tiles = [
        Tile(letter, half, hand, direction, ORIGIN)
        for letter, half in _PIECES
        for hand in (LEFT, RIGHT)
        for direction in range(DIRECTIONS)
    ]
    places = {tile: at for at, tile in enumerate(tiles)}

    def pieces(parts: tuple[Tile, ...]) -> list[list[int]]:
        return [[places[part._replace(place=ORIGIN)], *part.place] for part in parts]

    return {
        "growth": 2,
        "directions": [list(_position(step)) for step in ((1, 0), (0, 1))],
        "tiles": [
            {
                "pieces": pieces(substitute(tile)),
                "shape": {
                    "prefix": _id_prefix(tile),
                    "kind": _KINDS[tile.hand],
                    "outline": [list(corner) for corner in outline(tile)],
                },
            }
            for tile in tiles
        ],
        "start": pieces(SEED),
    }


def _record(tile: Tile) -> PatchRecord:
    vertices = tuple(_position(corner) for corner in outline(tile))
    a, b = tile.place
    return {
        "id": f"{_id_prefix(tile)}:{a}:{b}",
        "kind": _KINDS[tile.hand],
        "center": rounded_point(polygon_centroid(tuple(Vec(x, y) for x, y in vertices))),
        "vertices": tuple(rounded_point(vertex) for vertex in vertices),
        "orientation_token": str(tile.direction * 60),
        "chirality_token": tile.hand,
    }


def build_taylor_socolar_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    tiles = SEED
    for _ in range(depth):
        tiles = tuple(piece for tile in tiles for piece in substitute(tile))
    return patch_from_records(depth, [_record(tile) for tile in tiles])
