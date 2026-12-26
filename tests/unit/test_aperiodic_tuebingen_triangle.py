from __future__ import annotations

import cmath
import math
import unittest
from collections import Counter, defaultdict

from backend.simulation.aperiodic_family_manifest import (
    TUEBINGEN_THICK_KIND,
    TUEBINGEN_THIN_KIND,
)
from backend.simulation.aperiodic_golden_triangles import (
    LEFT,
    ORIGIN,
    RIGHT,
    Corner,
    position,
)
from backend.simulation.aperiodic_tuebingen_triangle import (
    SEED,
    Tile,
    build_tuebingen_triangle_patch,
    outline,
    substitute,
)

GOLDEN_MEAN = (1 + math.sqrt(5)) / 2


def _grow(tiles: tuple[Tile, ...], steps: int) -> tuple[Tile, ...]:
    for _ in range(steps):
        tiles = tuple(piece for tile in tiles for piece in substitute(tile))
    return tiles


def _area(tile: Tile) -> float:
    first, second, third = map(position, outline(tile))
    return ((second - first).conjugate() * (third - first)).imag / 2


def _sides(tiles: tuple[Tile, ...]) -> Counter[tuple[Corner, Corner]]:
    """Every side, in the direction in which its tile lies to the left."""
    return Counter(
        (corners[at], corners[(at + 1) % 3]) for corners in map(outline, tiles) for at in range(3)
    )


def _corner_kinds(tiles: tuple[Tile, ...]) -> set[tuple[tuple[int, int, str, int], ...]]:
    """The ways in which tiles meet all around a corner, whichever way they are turned."""

    def tenths(start: Corner, end: Corner) -> int:
        step = position(end) - position(start)
        return round(math.atan2(step.imag, step.real) / (math.pi / 5)) % 10

    around: defaultdict[Corner, list[tuple[int, int, str, int]]] = defaultdict(list)
    for tile in tiles:
        corners = outline(tile)
        for at, corner in enumerate(corners):
            first = tenths(corner, corners[(at + 1) % 3])
            width = (tenths(corner, corners[(at + 2) % 3]) - first) % 10
            around[corner].append((first, width, f"{tile.kind} {tile.hand}", at))
    return {
        min(
            tuple(
                sorted(((first + turn) % 10, width, name, at) for first, width, name, at in meeting)
            )
            for turn in range(10)
        )
        for meeting in around.values()
        if sum(width for _, width, _, _ in meeting) == 10
    }


class TuebingenTriangleTests(unittest.TestCase):
    def test_every_step_multiplies_the_area_and_keeps_the_seed(self) -> None:
        tiles = SEED
        for step in range(7):
            with self.subTest(step=step):
                grown = _grow(tiles, 1)
                self.assertLessEqual(set(tiles), set(grown))
                before, after = (sum(map(_area, patch)) for patch in (tiles, grown))
                self.assertAlmostEqual(after, before * GOLDEN_MEAN**2)
                tiles = grown

    def test_tiles_always_meet_along_whole_sides(self) -> None:
        tiles = _grow(SEED, 7)
        sides = _sides(tiles)
        self.assertEqual(set(sides.values()), {1})
        # The sides without a tile across are the rim, which is one ring around the patch.
        after = {start: end for start, end in sides if (end, start) not in sides}
        rim = [next(iter(after))]
        while (following := after[rim[-1]]) != rim[0]:
            rim.append(following)
        self.assertEqual(len(rim), len(after))
        self.assertGreater(min(abs(position(corner)) for corner in rim), 27)

    def test_the_two_hands_split_into_mirror_images(self) -> None:
        def pieces(tile: Tile, *, mirrored: bool) -> set[tuple[str, bool, frozenset[complex]]]:
            # Growing turns by half a turn: a thick tile's middle line still goes through 0,
            # and a thin one's base runs from 0 to minus the golden mean.
            half_angle = cmath.exp(1j * math.pi / 10)

            def mirror(point: complex) -> complex:
                if tile.kind == TUEBINGEN_THICK_KIND:
                    return half_angle * (point / half_angle).conjugate()
                return -GOLDEN_MEAN - point.conjugate()

            found = set()
            for piece in substitute(tile):
                corners = [position(corner) for corner in outline(piece)]
                if mirrored:
                    corners = [mirror(corner) for corner in corners]
                points = frozenset(
                    complex(round(point.real, 6) + 0.0, round(point.imag, 6) + 0.0)
                    for point in corners
                )
                found.add((piece.kind, (piece.hand == LEFT) != mirrored, points))
            return found

        for kind in (TUEBINGEN_THICK_KIND, TUEBINGEN_THIN_KIND):
            with self.subTest(kind):
                tile, other = (Tile(kind, hand, 0, ORIGIN) for hand in (LEFT, RIGHT))
                self.assertEqual(pieces(tile, mirrored=False), pieces(other, mirrored=True))
                self.assertNotEqual(
                    {points for _, _, points in pieces(tile, mirrored=False)},
                    {points for _, _, points in pieces(other, mirrored=False)},
                )

    def test_tiles_meet_only_in_the_ways_of_the_published_patch(self) -> None:
        # All 7,547 whole triangles of the published picture were read, and have 13.
        kinds = _corner_kinds(_grow(SEED[:1], 8))
        self.assertEqual(len(kinds), 13)
        # The seed is one of them, so the middle of the board is like any other part.
        self.assertEqual(_corner_kinds(_grow(SEED, 7)), kinds)

    def test_tiles_away_from_the_edge_have_three_neighbors(self) -> None:
        cells = build_tuebingen_triangle_patch(5).cells
        inside = [cell for cell in cells if math.hypot(*cell.center) < 9]
        self.assertGreater(len(inside), 700)
        self.assertEqual({len(cell.neighbors) for cell in inside}, {3})


if __name__ == "__main__":
    unittest.main()
