from __future__ import annotations

import math
import unittest
from collections import Counter

from shapely import STRtree
from shapely.geometry import Polygon

from backend.simulation.aperiodic_family_manifest import (
    PINWHEEL_2_1_LARGE_KIND,
    PINWHEEL_2_1_SMALL_KIND,
    PINWHEEL_2_1_TILE_FAMILY,
)
from backend.simulation.aperiodic_pinwheel_2_1 import GROWTH, LONG_LEG, build_pinwheel_2_1_patch
from backend.simulation.aperiodic_support import AperiodicPatchCell

DEPTHS = range(5)


def _sides(cell: AperiodicPatchCell) -> list[float]:
    corners = cell.vertices
    return sorted(math.dist(corner, corners[at - 1]) for at, corner in enumerate(corners))


class PinwheelTwoOneTests(unittest.TestCase):
    def test_tiles_have_two_sizes_however_often_they_split(self) -> None:
        # Splitting the small tiles too, or legs of 1 and 4, gives one more size each time.
        large = [1.0, LONG_LEG, math.hypot(1.0, LONG_LEG)]
        wanted = {
            PINWHEEL_2_1_LARGE_KIND: large,
            PINWHEEL_2_1_SMALL_KIND: [side / GROWTH for side in large],
        }
        for depth in DEPTHS:
            for cell in build_pinwheel_2_1_patch(depth).cells:
                for side, expected in zip(_sides(cell), wanted[cell.kind], strict=True):
                    self.assertAlmostEqual(side, expected, 9, f"{cell.id} at depth {depth}")

    def test_a_small_tile_grows_to_a_whole_large_one(self) -> None:
        self.assertAlmostEqual(GROWTH**2, 2 + math.sqrt(5), 12)
        larger = {cell.id: cell for cell in build_pinwheel_2_1_patch(3).cells}
        for cell in build_pinwheel_2_1_patch(2).cells:
            pieces = [larger[f"{cell.id}.{at}"] for at in range(5) if f"{cell.id}.{at}" in larger]
            kinds = [piece.kind for piece in pieces]
            if cell.kind == PINWHEEL_2_1_SMALL_KIND:
                self.assertEqual(kinds, [PINWHEEL_2_1_LARGE_KIND])
                for corner, grown in zip(cell.vertices, pieces[0].vertices, strict=True):
                    self.assertLess(math.dist([GROWTH * axis for axis in corner], grown), 1e-9)
            else:
                self.assertEqual(kinds, [PINWHEEL_2_1_SMALL_KIND] + 4 * [PINWHEEL_2_1_LARGE_KIND])

    def test_counts_follow_the_rule(self) -> None:
        large, small = 2, 0
        for depth in DEPTHS:
            kinds = Counter(cell.kind for cell in build_pinwheel_2_1_patch(depth).cells)
            self.assertEqual(kinds[PINWHEEL_2_1_LARGE_KIND], large)
            self.assertEqual(kinds[PINWHEEL_2_1_SMALL_KIND], small)
            large, small = 4 * large + small, large

    def test_tiles_fill_the_rectangle_without_overlaps(self) -> None:
        for depth in DEPTHS:
            tiles = [Polygon(cell.vertices) for cell in build_pinwheel_2_1_patch(depth).cells]
            self.assertAlmostEqual(
                sum(tile.area for tile in tiles) / (LONG_LEG * GROWTH ** (2 * depth)), 1, 9
            )
            tree = STRtree(tiles)
            for at, tile in enumerate(tiles):
                for other in tree.query(tile):
                    if other > at:
                        self.assertLess(tile.intersection(tiles[other]).area, 1e-9)

    def test_neighbors_share_a_part_of_a_side(self) -> None:
        cells = {cell.id: cell for cell in build_pinwheel_2_1_patch(3).cells}
        for cell in cells.values():
            self.assertGreater(len(cell.neighbors), 0)
            for neighbor in cell.neighbors:
                self.assertIn(cell.id, cells[neighbor].neighbors)
                shared = (
                    Polygon(cell.vertices)
                    .buffer(1e-7)
                    .intersection(Polygon(cells[neighbor].vertices).buffer(1e-7))
                )
                self.assertGreater(shared.length, 0.01)

    def test_cells_say_how_they_lie(self) -> None:
        cells = build_pinwheel_2_1_patch(2).cells
        self.assertEqual(len({cell.id for cell in cells}), len(cells))
        self.assertEqual({cell.tile_family for cell in cells}, {PINWHEEL_2_1_TILE_FAMILY})
        self.assertEqual({cell.chirality_token for cell in cells}, {"left", "right"})
        for cell in cells:
            self.assertIn(int(cell.orientation_token or -1), range(360))


if __name__ == "__main__":
    unittest.main()
