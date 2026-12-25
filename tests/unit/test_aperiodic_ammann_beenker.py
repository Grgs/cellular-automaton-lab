from __future__ import annotations

import json
import math
import sys
import unittest
from collections import deque
from pathlib import Path

import shapely
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.simulation.aperiodic_ammann_beenker import (
    SILVER_RATIO,
    build_ammann_beenker_patch,
    describe_splits,
)

_FIXTURE_PATH = ROOT / "frontend" / "test-fixtures" / "ammann-beenker-splits.json"
Point = tuple[float, float]


def _key(point: Point) -> Point:
    # Adding zero takes the sign off a zero.
    return (round(point[0], 4) + 0.0, round(point[1], 4) + 0.0)


class AmmannBeenkerTests(unittest.TestCase):
    def test_large_patch_has_no_gaps_or_overlaps(self) -> None:
        # Two depths more than the board's.
        patch = build_ammann_beenker_patch(5)
        # As far out as the patch reaches on every side.
        inside = [cell for cell in patch.cells if math.hypot(*cell.center) < 80]
        self.assertGreater(len(inside), 20_000)
        for cell in inside:
            self.assertEqual(len(cell.neighbors), 4, cell.id)
        tiles = [Polygon(cell.vertices) for cell in patch.cells]
        covered = shapely.union_all(tiles, grid_size=1e-6)
        self.assertAlmostEqual(sum(tile.area for tile in tiles), covered.area, places=1)

    def test_corners_are_those_of_the_cut_and_project_tiling(self) -> None:
        # The other definition of the tiling, which knows nothing of splitting: take a
        # corner's steps along the sides in three times their direction instead, and it
        # lands in a regular octagon with sides of length 1.
        patch = build_ammann_beenker_patch(4)
        beside: dict[Point, set[Point]] = {}
        for cell in patch.cells:
            corners = [_key(corner) for corner in cell.vertices]
            for at, corner in enumerate(corners):
                beside.setdefault(corner, set()).add(corners[at - 1])
                beside.setdefault(corners[at - 1], set()).add(corner)
        images: dict[Point, Point] = {(0.0, 0.0): (0.0, 0.0)}
        queue = deque(images)
        while queue:
            corner = queue.popleft()
            for other in beside[corner]:
                angle = math.atan2(other[1] - corner[1], other[0] - corner[0])
                turned = 3 * round(angle / (math.pi / 4)) * math.pi / 4
                x, y = images[corner]
                image = (x + math.cos(turned), y + math.sin(turned))
                if other not in images:
                    images[other] = image
                    queue.append(other)
                self.assertLess(math.dist(images[other], image), 1e-6)
        self.assertEqual(len(images), len(beside))
        farthest = max(
            x * math.cos(side * math.pi / 4) + y * math.sin(side * math.pi / 4)
            for x, y in images.values()
            for side in range(8)
        )
        self.assertLess(farthest, SILVER_RATIO / 2)
        # Corners fill the octagon, so a smaller one would not do.
        self.assertGreater(farthest, SILVER_RATIO / 2 - 0.05)

    def test_browser_tests_use_these_splits(self) -> None:
        self.assertEqual(json.loads(_FIXTURE_PATH.read_text()), describe_splits())


if __name__ == "__main__":
    unittest.main()
