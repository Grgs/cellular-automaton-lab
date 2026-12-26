from __future__ import annotations

import json
import math
import sys
import unittest
from pathlib import Path

from shapely import unary_union
from shapely.geometry import Point, Polygon

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.simulation.aperiodic_ammann_a2 import (
    ORIGIN,
    SEED,
    Tile,
    build_ammann_a2_patch,
    describe_splits,
    outline,
    position,
    substitute,
    tiles_at_depth,
)
from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A2_LARGE_KIND,
    AMMANN_A2_SMALL_KIND,
)

ROOT_PHI = math.sqrt((1 + math.sqrt(5)) / 2)
KINDS = (AMMANN_A2_SMALL_KIND, AMMANN_A2_LARGE_KIND)
_FIXTURE_PATH = ROOT / "frontend" / "test-fixtures" / "ammann-a2-splits.json"


def _polygon(tile: Tile) -> Polygon:
    return Polygon([position(corner) for corner in outline(tile)])


class AmmannA2Tests(unittest.TestCase):
    def test_the_large_tile_is_the_small_one_grown(self) -> None:
        def sides(kind: str) -> list[float]:
            points = [position(corner) for corner in outline(Tile(kind, 1, 1, ORIGIN))]
            pairs = zip(points, points[1:] + points[:1], strict=True)
            return sorted(math.dist(start, end) for start, end in pairs)

        small, large = (sides(kind) for kind in KINDS)
        for short, long in zip(small, large, strict=True):
            self.assertAlmostEqual(long, short * ROOT_PHI)

    def test_pieces_cover_the_grown_tile_in_every_position(self) -> None:
        for kind in KINDS:
            for x_sign in (1, -1):
                for y_sign in (1, -1):
                    with self.subTest(kind=kind, x_sign=x_sign, y_sign=y_sign):
                        tile = Tile(kind, x_sign, y_sign, ((2, 1), (-1, 3)))
                        # Growing also swaps x and y.
                        grown = Polygon(
                            [(y * ROOT_PHI, x * ROOT_PHI) for x, y in map(position, outline(tile))]
                        )
                        pieces = [_polygon(piece) for piece in substitute(tile)]
                        self.assertAlmostEqual(sum(piece.area for piece in pieces), grown.area)
                        self.assertLess(unary_union(pieces).symmetric_difference(grown).area, 1e-6)

    def test_the_seed_occurs_in_the_tiling(self) -> None:
        tiles: tuple[Tile, ...] = (Tile(AMMANN_A2_LARGE_KIND, 1, 1, ORIGIN),)
        for _ in range(12):
            tiles = tuple(piece for tile in tiles for piece in substitute(tile))
        present = set(tiles)
        self.assertTrue(
            any(all(tile._replace(corner=at.corner) in present for tile in SEED) for at in tiles)
        )

    def test_each_patch_continues_the_one_before(self) -> None:
        for depth in range(4):
            self.assertLessEqual(set(tiles_at_depth(depth)), set(tiles_at_depth(depth + 1)))

    def test_patch_has_no_gaps(self) -> None:
        # Two depths more than the board's.
        polygons = [Polygon(cell.vertices) for cell in build_ammann_a2_patch(6).cells]
        whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
        self.assertIsInstance(whole, Polygon)
        self.assertEqual(len(whole.interiors), 0)
        self.assertAlmostEqual(whole.area, sum(polygon.area for polygon in polygons), places=1)
        # It goes on as far on every side of the middle.
        self.assertGreater(whole.exterior.distance(Point(0, 0)), 80)

    def test_browser_tests_use_these_splits(self) -> None:
        self.assertEqual(json.loads(_FIXTURE_PATH.read_text()), describe_splits())


if __name__ == "__main__":
    unittest.main()
