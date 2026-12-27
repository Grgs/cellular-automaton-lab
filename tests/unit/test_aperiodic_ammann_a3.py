from __future__ import annotations

import math
import unittest
from collections import Counter
from itertools import pairwise

from shapely import unary_union
from shapely.geometry import Point, Polygon

from backend.simulation.aperiodic_ammann_a3 import (
    SEED,
    Tile,
    build_ammann_a3_patch,
    describe_start,
    lay_over,
    middle_tile,
    outline,
    patch_tiles,
    position,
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


def _length(value: tuple[int, int]) -> float:
    return value[0] + value[1] * PHI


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

    def test_each_patch_continues_the_smaller_ones(self) -> None:
        larger = patch_tiles(7)
        for depth in range(7):
            with self.subTest(depth=depth):
                # The same tiles with the same names, not only the same outlines.
                self.assertLess(set(patch_tiles(depth)), set(lay_over(larger, 7, depth)))

    def test_the_middle_tile_holds_the_point_that_stays(self) -> None:
        for depth in range(7):
            with self.subTest(depth=depth):
                self.assertIn(middle_tile(depth), patch_tiles(depth))
                # Where x + yi = -i * phi * (x + yi) + shift.
                xa, xb, ya, yb = describe_start(depth)["shift"]
                shift = complex(*position(((xa, xb), (ya, yb))))
                stays = shift / (1 + 1j * PHI)
                own = Polygon([position(corner) for corner in outline(middle_tile(depth))])
                self.assertTrue(own.contains(Point(stays.real, stays.imag)))

    def test_a_larger_patch_has_no_gaps_or_overlaps(self) -> None:
        # Tiles go around counterclockwise, so along a shared side they cancel out, also
        # where one runs along only a part of the other. Only the rim is left.
        ends: dict[tuple[int, tuple[int, int]], Counter[tuple[int, int]]] = {}
        for tile in patch_tiles(8):
            corners = outline(tile)
            for start, end in pairwise((*corners, corners[0])):
                level = int(start[0] != end[0])
                line = ends.setdefault((level, start[level]), Counter())
                line[start[1 - level]] += 1
                line[end[1 - level]] -= 1
        after: dict[tuple[tuple[int, int], ...], tuple[tuple[int, int], ...]] = {}
        for (level, across), line in ends.items():
            places = sorted((at for at, count in line.items() if count), key=_length)
            running = 0
            for one, other in pairwise(places):
                running += line[one]
                self.assertIn(running, (-1, 0, 1))
                if running:
                    first, last = (one, other)[::running]
                    corner = (first, across) if level else (across, first)
                    self.assertNotIn(corner, after)
                    after[corner] = (last, across) if level else (across, last)
        # It is one ring, so there are no gaps, and no tile lies on another.
        rim = [next(iter(after))]
        while (following := after[rim[-1]]) != rim[0]:
            rim.append(following)
        self.assertEqual(len(rim), len(after))

    def test_patch_has_no_gaps(self) -> None:
        polygons = [Polygon(cell.vertices) for cell in build_ammann_a3_patch(4).cells]
        whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
        self.assertIsInstance(whole, Polygon)
        self.assertEqual(len(whole.interiors), 0)
        self.assertAlmostEqual(whole.area, sum(polygon.area for polygon in polygons), places=2)


if __name__ == "__main__":
    unittest.main()
