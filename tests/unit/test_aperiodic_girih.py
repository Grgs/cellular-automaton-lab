from __future__ import annotations

import math
import unittest

from shapely import unary_union
from shapely.geometry import Polygon

from backend.simulation.aperiodic_family_manifest import (
    GIRIH_BOWTIE_KIND,
    GIRIH_DECAGON_KIND,
    GIRIH_HEXAGON_KIND,
)
from backend.simulation.aperiodic_girih import (
    SEED,
    Tile,
    build_girih_patch,
    outline,
    position,
    substitute,
)

PHI = (1 + math.sqrt(5)) / 2
CORNERS = {GIRIH_BOWTIE_KIND: 6, GIRIH_HEXAGON_KIND: 6, GIRIH_DECAGON_KIND: 10}


def _polygon(tile: Tile) -> Polygon:
    return Polygon([(p.real, p.imag) for p in map(position, outline(tile))])


def _grow(tiles: tuple[Tile, ...], steps: int) -> tuple[Tile, ...]:
    for _ in range(steps):
        tiles = tuple(piece for tile in tiles for piece in substitute(tile))
    return tiles


class GirihTests(unittest.TestCase):
    def test_tiles_have_unit_sides(self) -> None:
        for kind, count in CORNERS.items():
            points = [position(corner) for corner in outline(Tile(kind, (1, 0, 2, -1), 3))]
            self.assertEqual(len(points), count)
            for index, point in enumerate(points):
                self.assertAlmostEqual(abs(point - points[index - 1]), 1.0)

    def test_every_tile_grows_without_gaps_or_overlaps(self) -> None:
        for kind in CORNERS:
            tile = Tile(kind, (0, 0, 0, 0), 0)
            for steps in (1, 2, 3):
                with self.subTest(kind=kind, steps=steps):
                    polygons = [_polygon(piece) for piece in _grow((tile,), steps)]
                    area = sum(polygon.area for polygon in polygons)
                    self.assertAlmostEqual(area, _polygon(tile).area * PHI ** (4 * steps))
                    whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
                    self.assertIsInstance(whole, Polygon)
                    self.assertEqual(len(whole.interiors), 0)
                    self.assertAlmostEqual(whole.area, area, places=1)

    def test_a_decagon_returns_in_the_middle_after_two_steps(self) -> None:
        middle = _polygon(SEED[0]).centroid
        grown = [_polygon(tile) for tile in _grow(SEED, 2) if tile.kind == GIRIH_DECAGON_KIND]
        scale = PHI**4
        self.assertTrue(
            any(
                abs(polygon.centroid.x - middle.x * scale) < 1e-6
                and abs(polygon.centroid.y - middle.y * scale) < 1e-6
                for polygon in grown
            )
        )

    def test_decagons_inside_the_patch_have_seven_eight_or_ten_neighbors(self) -> None:
        # A decagon that fills the notch of a bowtie shares two sides with it.
        cells = build_girih_patch(3).cells
        whole = unary_union([Polygon(cell.vertices).buffer(1e-6) for cell in cells])
        inside = [
            cell
            for cell in cells
            if cell.kind == GIRIH_DECAGON_KIND
            and whole.buffer(-0.01).contains(Polygon(cell.vertices))
        ]
        self.assertGreater(len(inside), 100)
        self.assertEqual({len(cell.neighbors) for cell in inside}, {7, 8, 10})


if __name__ == "__main__":
    unittest.main()
