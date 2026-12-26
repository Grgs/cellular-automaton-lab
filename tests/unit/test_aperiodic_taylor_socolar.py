from __future__ import annotations

import unittest
from collections import Counter, defaultdict

from backend.simulation.aperiodic_taylor_socolar import (
    LEFT,
    LOWER,
    RIGHT,
    SEED,
    UPPER,
    Place,
    Tile,
    build_taylor_socolar_patch,
    outline,
    substitute,
)

# Socolar and Taylor's own drawing of where the left- and right-handed hexagons lie
# (arXiv:1009.1419, the pattern of mirror image tiles), from the corner that they call
# (0, 0). All 65 rows of 65 were compared once; these are the first 16 of the first 16.
PUBLISHED_HANDS = (
    "LLLRLLRRLLLRRLRR",
    "RLLRLRLRLRLRLRLR",
    "RRLLLLRLLRRRLLRL",
    "LLRRRLRLRLRLRLRL",
    "RRRLLLLRLRLLRLLR",
    "RLRRRLLLLLRRRRLL",
    "LRLLRRRRRLLLRRLR",
    "LLRRLRLRRLRRLRLL",
    "RRRLRRLLLLLRLLRR",
    "RLLRLRRRRLLRLRLL",
    "RRLLRLRLRRLLLLLR",
    "LLLRRLRLLLRRRRRL",
    "LRRLLLLRRRRLRLRR",
    "RLRRRLLLRLRLRLRL",
    "LRLLRRRRLRRLLLRR",
    "LLRRLRLRLRLRLRLR",
)


def _grow(tiles: tuple[Tile, ...], steps: int) -> tuple[Tile, ...]:
    for _ in range(steps):
        tiles = tuple(piece for tile in tiles for piece in substitute(tile))
    return tiles


def _sides(tiles: tuple[Tile, ...]) -> Counter[tuple[Place, Place]]:
    """Every side, in the direction in which its tile lies to the left."""
    return Counter(
        (corners[at], corners[(at + 1) % 4]) for corners in map(outline, tiles) for at in range(4)
    )


class TaylorSocolarTests(unittest.TestCase):
    def test_hands_are_those_of_the_published_drawing(self) -> None:
        hands = {tile.place: tile.hand[0].upper() for tile in _grow(SEED, 7)}
        rows = tuple(
            "".join(hands[2 * across + up, up - across] for across in range(16)) for up in range(16)
        )
        self.assertEqual(rows, PUBLISHED_HANDS)

    def test_the_halves_of_a_hexagon_belong_together(self) -> None:
        hexagons: defaultdict[Place, list[Tile]] = defaultdict(list)
        for tile in _grow(SEED, 6):
            hexagons[tile.place].append(tile)
        whole = [halves for halves in hexagons.values() if len(halves) == 2]
        self.assertGreater(len(whole), 4000)
        for one, other in whole:
            self.assertEqual((one.letter, one.hand), (other.letter, other.hand))
            self.assertEqual({one.half, other.half}, {UPPER, LOWER})
            self.assertEqual((one.direction - other.direction) % 6, 3)
        self.assertEqual(
            {(one.letter, one.hand) for one, _ in whole},
            {(letter, hand) for letter in "ABCDEFG" for hand in (LEFT, RIGHT)},
        )

    def test_every_step_keeps_the_tiles_and_their_marks(self) -> None:
        tiles = SEED
        for step in range(7):
            with self.subTest(step=step):
                grown = _grow(tiles, 1)
                self.assertEqual(len(set(grown)), 4 * len(tiles))
                self.assertLessEqual(set(tiles), set(grown))
                tiles = grown

    def test_tiles_always_meet_along_whole_sides(self) -> None:
        tiles = _grow(SEED, 6)
        sides = _sides(tiles)
        self.assertEqual(set(sides.values()), {1})
        # The sides without a tile across are the rim, which is one ring around the patch.
        after = {start: end for start, end in sides if (end, start) not in sides}
        rim = [next(iter(after))]
        while (following := after[rim[-1]]) != rim[0]:
            rim.append(following)
        self.assertEqual(len(rim), len(after))

    def test_cells_away_from_the_edge_have_four_neighbors(self) -> None:
        cells = build_taylor_socolar_patch(4).cells
        inside = [cell for cell in cells if max(map(abs, cell.center)) < 8]
        self.assertGreater(len(inside), 190)
        self.assertEqual({len(cell.neighbors) for cell in inside}, {4})


if __name__ == "__main__":
    unittest.main()
