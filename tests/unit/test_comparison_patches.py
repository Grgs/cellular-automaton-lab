"""Check that each patch tiling can fill a window around the seed."""

from __future__ import annotations

import unittest

from shapely.geometry import Polygon, box
from shapely.ops import unary_union

from backend.simulation.rule_context_frames import topology_frame_for
from backend.simulation.seeding.comparison import board_size_for
from backend.simulation.seeding.patches import (
    COMPARISON_PATCH_DEPTHS,
    SEED_CENTER_CELLS,
    comparison_patch_depth,
    seeding_frame_for,
)
from backend.simulation.seeding.traversal import bfs_ring_order
from backend.simulation.topology import build_topology
from backend.simulation.topology_catalog import (
    SUPPORTED_GEOMETRIES,
    geometry_uses_patch_depth,
    get_topology_variant_for_geometry,
    is_hyperbolic_geometry,
    maximum_patch_depth_for_tiling_family,
    unsafe_maximum_patch_depth_for_tiling_family,
)

PATCH_GEOMETRIES = [
    geometry for geometry in SUPPORTED_GEOMETRIES if geometry_uses_patch_depth(geometry)
]
# A hyperbolic board is shown whole, rim included, so it has no window to fill.
WINDOWED_GEOMETRIES = [
    geometry for geometry in PATCH_GEOMETRIES if not is_hyperbolic_geometry(geometry)
]


class ComparisonPatchTests(unittest.TestCase):
    def test_tables_name_patch_tilings_at_depths_the_lab_allows(self) -> None:
        for geometry in {*COMPARISON_PATCH_DEPTHS, *SEED_CENTER_CELLS}:
            self.assertIn(geometry, PATCH_GEOMETRIES)
        for geometry in PATCH_GEOMETRIES:
            family = get_topology_variant_for_geometry(geometry).tiling_family
            deepest = max(
                maximum_patch_depth_for_tiling_family(family),
                unsafe_maximum_patch_depth_for_tiling_family(family) or 0,
            )
            self.assertLessEqual(comparison_patch_depth(geometry), deepest)

    def test_every_patch_has_room_for_a_wave(self) -> None:
        for geometry in WINDOWED_GEOMETRIES:
            with self.subTest(geometry=geometry):
                board = build_topology(geometry, *board_size_for(geometry, 16))
                self.assertGreater(board.cell_count, 250)

    def test_every_patch_fills_a_wide_window_around_the_seed(self) -> None:
        for geometry in WINDOWED_GEOMETRIES:
            with self.subTest(geometry=geometry):
                frame = seeding_frame_for(build_topology(geometry, *board_size_for(geometry, 16)))
                cells = [Polygon(cell.vertices or ()) for cell in frame.cells]
                cell_area = sum(cell.area for cell in cells) / len(cells)
                # Close the hairline gaps that rounded vertices leave between cells.
                patch = unary_union([cell.buffer(cell_area**0.5 * 1e-3) for cell in cells])
                height = (min(120, 0.4 * len(cells)) * cell_area / 1.5) ** 0.5
                x, y = frame.center
                window = box(x - height * 0.75, y - height / 2, x + height * 0.75, y + height / 2)
                self.assertLess(window.difference(patch).area, window.area * 1e-3)

    def test_named_center_applies_only_to_the_comparison_patch(self) -> None:
        for geometry, center_cell in SEED_CENTER_CELLS.items():
            depth = comparison_patch_depth(geometry)
            patch = build_topology(geometry, 1, 1, depth)
            self.assertEqual(bfs_ring_order(seeding_frame_for(patch))[0], center_cell)
            smaller = build_topology(geometry, 1, 1, depth - 1)
            self.assertIs(seeding_frame_for(smaller), topology_frame_for(smaller))


if __name__ == "__main__":
    unittest.main()
