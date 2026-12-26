from __future__ import annotations

import unittest

from shapely import unary_union
from shapely.geometry import Point, Polygon

from backend.simulation.aperiodic_conch import (
    GROWTH,
    SEED,
    Tile,
    build_conch_patch,
    outline,
    position,
    substitute,
)


def _polygon(tile: Tile) -> Polygon:
    return Polygon([(p.real, p.imag) for p in map(position, outline(tile))])


class ConchTests(unittest.TestCase):
    def test_growth_solves_the_published_equation(self) -> None:
        self.assertAlmostEqual(abs(GROWTH**4 - GROWTH + 1), 0.0, places=14)
        self.assertAlmostEqual(abs(GROWTH), 1.184, places=3)

    def test_every_step_multiplies_the_area_and_keeps_the_seed(self) -> None:
        tiles = SEED
        for step in range(12):
            with self.subTest(step=step):
                grown = tuple(child for tile in tiles for child in substitute(tile))
                self.assertLessEqual(set(tiles), set(grown))
                before = sum(_polygon(tile).area for tile in tiles)
                after = sum(_polygon(tile).area for tile in grown)
                self.assertAlmostEqual(after, before * abs(GROWTH) ** 2)
                tiles = grown

    def test_patch_has_no_gaps_or_overlaps(self) -> None:
        polygons = [Polygon(cell.vertices) for cell in build_conch_patch(7).cells]
        whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
        self.assertIsInstance(whole, Polygon)
        self.assertEqual(len(whole.interiors), 0)
        self.assertAlmostEqual(whole.area, sum(polygon.area for polygon in polygons), places=1)
        # It is narrow, but goes on in every direction from the middle.
        self.assertGreater(whole.exterior.distance(Point(0, 0)), 23)

    def test_tiles_away_from_the_edge_have_four_neighbors(self) -> None:
        cells = build_conch_patch(5).cells
        # The patch is longer than it is wide, so measure to its nearest edge.
        whole = unary_union([Polygon(cell.vertices).buffer(1e-6) for cell in cells])
        inside = [cell for cell in cells if whole.exterior.distance(Point(cell.center)) > 1.5]
        self.assertGreater(len(inside), 100)
        self.assertEqual({len(cell.neighbors) for cell in inside}, {4})


if __name__ == "__main__":
    unittest.main()
