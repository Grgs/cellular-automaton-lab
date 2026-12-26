from __future__ import annotations

import math
import unittest
from collections import Counter

from shapely import unary_union
from shapely.geometry import Polygon

from backend.simulation.aperiodic_danzer_7_fold import (
    ARROWS,
    SEED,
    Corner,
    Tile,
    build_danzer_7_fold_patch,
    lay_over,
    outline,
    patch_tiles,
    position,
    substitute,
)

GROWTH = 1 + 2 * math.cos(math.pi / 7)
ORIGIN: Corner = (0, 0, 0, 0, 0, 0)
SINES = [math.sin(count * math.pi / 7) / math.sin(math.pi / 7) for count in (1, 2, 3)]


def _polygon(tile: Tile, scale: float = 1.0) -> Polygon:
    points = [position(corner) * scale for corner in outline(tile)]
    return Polygon([(point.real, point.imag) for point in points])


def _grow(tiles: tuple[Tile, ...], steps: int) -> tuple[Tile, ...]:
    for _ in range(steps):
        tiles = tuple(piece for tile in tiles for piece in substitute(tile))
    return tiles


class Danzer7FoldTests(unittest.TestCase):
    def test_sides_are_the_published_sines(self) -> None:
        for kind in ARROWS:
            points = [position(corner) for corner in outline(Tile(kind, ORIGIN, 3, -1))]
            for index, point in enumerate(points):
                length = abs(point - points[index - 1])
                self.assertLess(min(abs(length - sine) for sine in SINES), 1e-9)

    def test_pieces_cover_the_grown_tile(self) -> None:
        for kind in ARROWS:
            for hand in (1, -1):
                with self.subTest(kind=kind, hand=hand):
                    tile = Tile(kind, (1, 0, -2, 0, 1, 0), 5, hand)
                    grown = _polygon(tile, scale=GROWTH)
                    pieces = [_polygon(piece) for piece in substitute(tile)]
                    self.assertAlmostEqual(sum(piece.area for piece in pieces), grown.area)
                    self.assertLess(unary_union(pieces).symmetric_difference(grown).area, 1e-6)

    def test_tiles_that_share_a_side_agree_on_its_arrow(self) -> None:
        arrows: dict[frozenset[Corner], tuple[Corner, Corner]] = {}
        shared = 0
        for tile in _grow((Tile("danzer-7-fold-wide", ORIGIN, 0, 1),), 3):
            corners = outline(tile)
            for start, end in ARROWS[tile.kind]:
                arrow = (corners[start], corners[end])
                shared += frozenset(arrow) in arrows
                self.assertEqual(arrows.setdefault(frozenset(arrow), arrow), arrow)
        self.assertGreater(shared, 900)

    def test_the_star_occurs_in_the_tiling_and_returns_every_second_step(self) -> None:
        stars: dict[Corner, set[tuple[int, int]]] = {}
        for tile in _grow((Tile("danzer-7-fold-wide", ORIGIN, 0, 1),), 4):
            if tile.kind == "danzer-7-fold-slim":
                stars.setdefault(tile.corner, set()).add((tile.direction, tile.hand))
        self.assertIn({(tile.direction, tile.hand) for tile in SEED}, stars.values())
        self.assertLessEqual(set(SEED), set(_grow(SEED, 2)))

    def test_each_patch_continues_the_smaller_ones(self) -> None:
        larger = patch_tiles(4)
        for depth in range(4):
            with self.subTest(depth=depth):
                # The same tiles with the same names, not only the same outlines.
                self.assertLess(set(patch_tiles(depth)), set(lay_over(larger, 4, depth)))

    def test_a_larger_patch_has_no_gaps_or_overlaps(self) -> None:
        sides: Counter[tuple[Corner, Corner]] = Counter()
        for tile in patch_tiles(4):
            corners = outline(tile)[:: tile.hand]
            sides.update((corners[at - 1], corner) for at, corner in enumerate(corners))
        self.assertEqual(set(sides.values()), {1})
        # The sides without a tile across are the rim: one ring around the star.
        after = {start: end for start, end in sides if (end, start) not in sides}
        rim = [next(iter(after))]
        while (following := after[rim[-1]]) != rim[0]:
            rim.append(following)
        self.assertEqual(len(rim), len(after))
        self.assertGreater(min(abs(position(corner)) for corner in rim), 100)

    def test_patch_has_no_gaps(self) -> None:
        polygons = [Polygon(cell.vertices) for cell in build_danzer_7_fold_patch(2).cells]
        whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
        self.assertIsInstance(whole, Polygon)
        self.assertEqual(len(whole.interiors), 0)
        self.assertAlmostEqual(whole.area, sum(polygon.area for polygon in polygons), places=2)


if __name__ == "__main__":
    unittest.main()
