from __future__ import annotations

import math
import unittest

from shapely import unary_union
from shapely.geometry import Polygon

from backend.simulation.aperiodic_ammann_a3 import (
    SEED,
    Tile,
    build_ammann_a3_patch,
    outline,
    substitute,
)
from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A3_EIGHT_CORNER_KIND,
    AMMANN_A3_SIX_CORNER_KIND,
    AMMANN_A3_TEN_CORNER_KIND,
)

PHI = (1 + math.sqrt(5)) / 2
ORIGIN = ((0, 0), (0, 0))
KINDS = {
    AMMANN_A3_SIX_CORNER_KIND: 6,
    AMMANN_A3_EIGHT_CORNER_KIND: 8,
    AMMANN_A3_TEN_CORNER_KIND: 10,
}


def _polygon(tile: Tile, scale: float = 1.0) -> Polygon:
    return Polygon(
        [((xa + xb * PHI) * scale, (ya + yb * PHI) * scale) for (xa, xb), (ya, yb) in outline(tile)]
    )


class AmmannA3Tests(unittest.TestCase):
    def test_kinds_are_named_after_their_corners(self) -> None:
        for kind, corners in KINDS.items():
            self.assertEqual(len(outline(Tile(kind, 0, ORIGIN))), corners)

    def test_pieces_cover_the_grown_tile_in_every_position(self) -> None:
        for kind in KINDS:
            for quarter_turns in range(4):
                with self.subTest(kind=kind, quarter_turns=quarter_turns):
                    tile = Tile(kind, quarter_turns, ((2, 1), (-1, 3)))
                    grown = _polygon(tile, scale=PHI)
                    pieces = [_polygon(piece) for piece in substitute(tile)]
                    self.assertAlmostEqual(sum(piece.area for piece in pieces), grown.area)
                    self.assertLess(unary_union(pieces).symmetric_difference(grown).area, 1e-6)

    def test_the_seed_occurs_in_the_tiling(self) -> None:
        tiles: tuple[Tile, ...] = (Tile(AMMANN_A3_EIGHT_CORNER_KIND, 0, ORIGIN),)
        for _ in range(6):
            tiles = tuple(piece for tile in tiles for piece in substitute(tile))
        present = set(tiles)

        def moved(tile: Tile, by: Tile) -> Tile:
            (xa, xb), (ya, yb) = tile.shift
            (da, db), (ea, eb) = by.shift
            return Tile(tile.kind, tile.quarter_turns, ((xa + da, xb + db), (ya + ea, yb + eb)))

        anchor = next(tile for tile in SEED if tile.shift == ORIGIN)
        places = [t for t in tiles if t[:2] == anchor[:2]]
        self.assertTrue(any(all(moved(tile, by) in present for tile in SEED) for by in places))

    def test_patch_has_no_gaps(self) -> None:
        polygons = [Polygon(cell.vertices) for cell in build_ammann_a3_patch(4).cells]
        whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
        self.assertIsInstance(whole, Polygon)
        self.assertEqual(len(whole.interiors), 0)
        self.assertAlmostEqual(whole.area, sum(polygon.area for polygon in polygons), places=2)


if __name__ == "__main__":
    unittest.main()
