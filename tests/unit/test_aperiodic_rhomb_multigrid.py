from __future__ import annotations

import sys
import unittest
from pathlib import Path

import shapely
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.simulation.aperiodic_prototiles import build_aperiodic_patch
from tools.standalone_wall_data import LINE_GRID_TILINGS

# Past the sizes at which a coarser nudge first left gaps: 1e-3 in the 12-fold
# at depth 6, and 1e-5 in the 11-fold at depth 7. Penrose P3 has far fewer tiles
# at each depth, so it goes deeper.
_LARGE_DEPTHS = {"hendecagonal-11-fold": 7, "penrose-p3-rhombs": 8, "penrose-p3-rhombs-vertex": 8}
_LARGE_DEPTH = 6


class RhombMultigridTests(unittest.TestCase):
    def test_large_patches_have_no_gaps_or_overlaps(self) -> None:
        for geometry in LINE_GRID_TILINGS:
            with self.subTest(geometry):
                patch = build_aperiodic_patch(geometry, _LARGE_DEPTHS.get(geometry, _LARGE_DEPTH))
                tiles = [Polygon(cell.vertices) for cell in patch.cells]
                covered = shapely.union_all(tiles, grid_size=1e-6)
                self.assertAlmostEqual(sum(tile.area for tile in tiles), covered.area, places=2)
                # Grown a little, so that rounded corners leave no slits.
                joined = shapely.union_all(
                    [tile.buffer(1e-5, join_style="mitre") for tile in tiles]
                )
                parts = shapely.get_parts(joined)
                self.assertEqual(sum(len(part.interiors) for part in parts), 0)


if __name__ == "__main__":
    unittest.main()
