"""Checks of the hyperbolic tilings that do not rely on how they are built."""

from __future__ import annotations

import math
import unittest
from collections import Counter, defaultdict
from itertools import pairwise

from backend.simulation.hyperbolic_tilings import (
    DISK_RADIUS,
    Point,
    RegularTiling,
    disk_distance,
    disk_point,
)
from backend.simulation.seeding.patches import seeding_frame_for
from backend.simulation.seeding.shapes import NAMED_PATTERNS, place_pattern
from backend.simulation.topology import build_topology
from backend.simulation.topology_catalog import SUPPORTED_GEOMETRIES, is_hyperbolic_geometry
from backend.simulation.topology_family_manifest import HYPERBOLIC_TILINGS

RINGS = 4


def _angle(corner: tuple[float, float], *ends: tuple[float, float]) -> float:
    """The hyperbolic angle at a corner, from the lengths of the triangle's sides."""
    left, right = (disk_distance(corner, end) for end in ends)
    opposite = disk_distance(*ends)
    return math.acos(
        (math.cosh(left) * math.cosh(right) - math.cosh(opposite))
        / (math.sinh(left) * math.sinh(right))
    )


class HyperbolicTilingTests(unittest.TestCase):
    def test_the_catalog_lists_every_tiling(self) -> None:
        listed = {name for name in SUPPORTED_GEOMETRIES if is_hyperbolic_geometry(name)}
        self.assertEqual(listed, set(HYPERBOLIC_TILINGS))

    def test_heptagon_rings_match_the_published_recurrence(self) -> None:
        # OEIS A001354: a(n+1) = 3 a(n) - a(n-1).
        rings = Counter(tile.ring for tile in RegularTiling(7, 3).tiles(6))
        self.assertEqual([rings[0], rings[1], rings[2]], [1, 7, 21])
        counts = [rings[ring] for ring in range(1, 7)]
        for (before, now), after in zip(pairwise(counts), counts[2:], strict=False):
            self.assertEqual(after, 3 * now - before)

    def test_triangles_are_the_corners_of_heptagons(self) -> None:
        self._assert_tiles_are_corners((3, 7), (7, 3), rings=6, dual_rings=6)

    def test_heptagons_are_the_corners_of_triangles(self) -> None:
        self._assert_tiles_are_corners((7, 3), (3, 7), rings=2, dual_rings=9)

    def test_squares_and_pentagons_are_each_others_corners(self) -> None:
        self._assert_tiles_are_corners((4, 5), (5, 4), rings=3, dual_rings=5)
        self._assert_tiles_are_corners((5, 4), (4, 5), rings=2, dual_rings=5)

    def _assert_tiles_are_corners(
        self, tiling: tuple[int, int], dual: tuple[int, int], *, rings: int, dual_rings: int
    ) -> None:
        """Count a tiling's rings on the other tiling's sides, walking from corner to corner."""
        beside: defaultdict[Point, set[Point]] = defaultdict(set)
        for tile in RegularTiling(*dual).tiles(dual_rings):
            for index, corner in enumerate(tile.corners):
                beside[corner].add(tile.corners[index - 1])
                beside[tile.corners[index - 1]].add(corner)
        nearest = min(beside, key=lambda corner: math.hypot(*corner))
        reached, ring = {nearest}, {nearest}
        counts = [1]
        for _ in range(rings):
            self.assertEqual({len(beside[corner]) for corner in ring}, {dual[1]})
            ring = {near for corner in ring for near in beside[corner]} - reached
            reached |= ring
            counts.append(len(ring))
        found = Counter(tile.ring for tile in RegularTiling(*tiling).tiles(rings))
        self.assertEqual([found[number] for number in range(rings + 1)], counts)

    def test_tiles_are_equal_regular_polygons(self) -> None:
        for sides, around in HYPERBOLIC_TILINGS.values():
            with self.subTest(sides=sides, around=around):
                side = 2 * math.acosh(math.cos(math.pi / sides) / math.sin(math.pi / around))
                # Farther out, six decimals are too few to measure a tile by.
                for tile in RegularTiling(sides, around).tiles(2):
                    self.assertEqual(len(set(tile.corners)), sides)
                    for index, corner in enumerate(tile.corners):
                        before, after = tile.corners[index - 1], tile.corners[(index + 1) % sides]
                        self.assertAlmostEqual(disk_distance(corner, after), side, places=4)
                        self.assertAlmostEqual(
                            _angle(corner, before, after), 2 * math.pi / around, places=4
                        )

    def test_corners_and_neighbors_agree_with_the_drawing(self) -> None:
        """The drawing and the exact neighbors come from the same vectors by separate steps."""
        for sides, around in HYPERBOLIC_TILINGS.values():
            with self.subTest(sides=sides, around=around):
                tiles = RegularTiling(sides, around).tiles(RINGS)
                self.assertEqual(len({tile.center for tile in tiles}), len(tiles))
                at_corner = Counter(corner for tile in tiles for corner in tile.corners)
                self.assertLessEqual(max(at_corner.values()), around)
                corner_sets = [set(tile.corners) for tile in tiles]
                for index, tile in enumerate(tiles):
                    sharing_side = {
                        other
                        for other, corners in enumerate(corner_sets)
                        if other != index and len(corners & corner_sets[index]) == 2
                    }
                    self.assertEqual(set(tile.neighbors), sharing_side)
                    if tile.ring < RINGS:
                        self.assertEqual(len(tile.neighbors), sides)
                    # The tiles at a corner are at most this many steps apart.
                    if tile.ring <= RINGS - around // 2:
                        self.assertEqual({at_corner[corner] for corner in tile.corners}, {around})

    def test_a_larger_board_keeps_the_tiles_of_a_smaller_one(self) -> None:
        for geometry in HYPERBOLIC_TILINGS:
            small, large = (build_topology(geometry, 0, 0, rings) for rings in (3, RINGS))
            for cell in small.cells:
                self.assertEqual(large.get_cell(cell.id).vertices, cell.vertices)

    def test_the_drawing_is_the_same_mirrored(self) -> None:
        for sides, around in HYPERBOLIC_TILINGS.values():
            centers = {tile.center for tile in RegularTiling(sides, around).tiles(RINGS)}
            self.assertEqual({(-x + 0.0, y) for x, y in centers}, centers)

    def test_unsupported_tilings_are_refused(self) -> None:
        for sides, around in ((6, 3), (4, 4), (5, 3), (11, 3)):
            with self.subTest(sides=sides, around=around), self.assertRaises(ValueError):
                _ = RegularTiling(sides, around).tiles(1)

    def test_distance_undoes_walking(self) -> None:
        self.assertEqual(disk_point(0, 0), (0.0, 0.0))
        self.assertAlmostEqual(disk_distance((0.0, 0.0), disk_point(1.2, -0.5)), 1.3)
        self.assertLess(math.hypot(*disk_point(5, 5)), DISK_RADIUS)

    def test_named_shapes_keep_their_cells_apart(self) -> None:
        for geometry in HYPERBOLIC_TILINGS:
            frame = seeding_frame_for(build_topology(geometry, 0, 0, RINGS))
            self.assertEqual(frame.center, (0.0, 0.0))
            for name, offsets in NAMED_PATTERNS.items():
                with self.subTest(geometry=geometry, name=name):
                    self.assertEqual(len(place_pattern(frame, offsets, on_disk=True)), len(offsets))


if __name__ == "__main__":
    unittest.main()
