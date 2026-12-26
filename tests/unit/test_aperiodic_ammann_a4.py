from __future__ import annotations

import math
import unittest
from itertools import product

from shapely import unary_union
from shapely.geometry import Point, Polygon

from backend.simulation.aperiodic_ammann_a4 import (
    ORIGIN,
    SEED,
    SilverPoint,
    Tile,
    build_ammann_a4_patch,
    outline,
    substitute,
)
from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A4_EIGHT_CORNER_KIND,
    AMMANN_A4_SIX_CORNER_KIND,
)

ROOT_2 = math.sqrt(2)
KINDS = {
    AMMANN_A4_SIX_CORNER_KIND: 6,
    AMMANN_A4_EIGHT_CORNER_KIND: 8,
}


def _polygon(tile: Tile, scale: float = 1.0) -> Polygon:
    return Polygon(
        [
            ((xa + xb * ROOT_2) * scale, (ya + yb * ROOT_2) * scale)
            for (xa, xb), (ya, yb) in outline(tile)
        ]
    )


class AmmannA4Tests(unittest.TestCase):
    def test_kinds_are_named_after_their_corners(self) -> None:
        for kind, corners in KINDS.items():
            self.assertEqual(len(outline(Tile(kind, False, 0, ORIGIN))), corners)

    def test_pieces_cover_the_grown_tile_in_every_position(self) -> None:
        for kind in KINDS:
            for mirrored, quarter_turns in product((False, True), range(4)):
                with self.subTest(kind=kind, mirrored=mirrored, quarter_turns=quarter_turns):
                    tile = Tile(kind, mirrored, quarter_turns, ((2, 1), (-1, 3)))
                    grown = _polygon(tile, scale=1 + ROOT_2)
                    pieces = [_polygon(piece) for piece in substitute(tile)]
                    self.assertAlmostEqual(sum(piece.area for piece in pieces), grown.area)
                    self.assertLess(unary_union(pieces).symmetric_difference(grown).area, 1e-6)

    def test_the_seed_occurs_in_the_tiling_and_grows_around_itself(self) -> None:
        tiles: tuple[Tile, ...] = (Tile(AMMANN_A4_EIGHT_CORNER_KIND, False, 0, ORIGIN),)
        for _ in range(4):
            tiles = tuple(piece for tile in tiles for piece in substitute(tile))
        present = {frozenset(outline(tile)) for tile in tiles}

        def moved(tile: Tile, corner: SilverPoint) -> frozenset[SilverPoint]:
            (da, db), (ea, eb) = corner
            return frozenset(
                ((xa + da, xb + db), (ya + ea, yb + eb)) for (xa, xb), (ya, yb) in outline(tile)
            )

        corners = {corner for shape in present for corner in shape}
        self.assertTrue(any(all(moved(t, corner) in present for t in SEED) for corner in corners))
        grown = {frozenset(outline(piece)) for tile in SEED for piece in substitute(tile)}
        self.assertLessEqual({frozenset(outline(tile)) for tile in SEED}, grown)

    def test_eight_corner_pieces_keep_the_symmetry_of_their_tile(self) -> None:
        def pieces(mirrored: bool, quarter_turns: int, shift: SilverPoint) -> set[object]:
            tile = Tile(AMMANN_A4_EIGHT_CORNER_KIND, mirrored, quarter_turns, shift)
            return {frozenset(outline(piece)) for piece in substitute(tile)}

        side = (2, 1)
        standing = pieces(False, 0, ORIGIN)
        self.assertEqual(pieces(False, 2, (side, side)), standing)
        self.assertEqual(pieces(True, 3, ORIGIN), standing)
        self.assertEqual(pieces(True, 1, (side, side)), standing)

    def test_larger_patches_keep_every_tile_and_its_name(self) -> None:
        for depth in range(4):
            smaller, larger = (
                {cell.id: cell.vertices for cell in build_ammann_a4_patch(at).cells}
                for at in (depth, depth + 1)
            )
            self.assertLessEqual(smaller.items(), larger.items())

    def test_patch_has_no_gaps(self) -> None:
        # Two depths more than the board's.
        polygons = [Polygon(cell.vertices) for cell in build_ammann_a4_patch(5).cells]
        whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
        self.assertIsInstance(whole, Polygon)
        self.assertEqual(len(whole.interiors), 0)
        self.assertAlmostEqual(whole.area, sum(polygon.area for polygon in polygons), places=1)
        # It goes on as far on every side of the middle.
        self.assertGreater(whole.exterior.distance(Point(0, 0)), 80)


if __name__ == "__main__":
    unittest.main()
