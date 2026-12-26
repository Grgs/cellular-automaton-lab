from __future__ import annotations

import cmath
import math
import unittest
from collections import Counter

from shapely import unary_union
from shapely.geometry import Polygon

from backend.simulation.aperiodic_family_manifest import (
    P1_BOAT_KIND,
    P1_DIAMOND_KIND,
    P1_PENTAGON_KIND,
    P1_STAR_KIND,
)
from backend.simulation.aperiodic_penrose_p1 import (
    SEED,
    Tile,
    lay_over,
    middle_star,
    outline,
    patch_tiles,
    position,
    substitute,
)

PHI = (1 + math.sqrt(5)) / 2
STARTS = (
    Tile(P1_PENTAGON_KIND, (0, 0, 0, 0), 0, 0),
    Tile(P1_PENTAGON_KIND, (0, 0, 0, 0), 0, 1),
    Tile(P1_PENTAGON_KIND, (0, 0, 0, 0), 0, 2),
    Tile(P1_STAR_KIND, (0, 0, 0, 0), 0),
    Tile(P1_BOAT_KIND, (0, 0, 0, 0), 0),
    Tile(P1_DIAMOND_KIND, (0, 0, 0, 0), 0),
)


def _polygon(tile: Tile) -> Polygon:
    return Polygon([(p.real, p.imag) for p in map(position, outline(tile))])


def _grow(tiles: tuple[Tile, ...], steps: int) -> tuple[Tile, ...]:
    for _ in range(steps):
        tiles = tuple(piece for tile in tiles for piece in substitute(tile))
    return tiles


def _internal(tile: Tile) -> complex:
    """A tile's middle in internal space: its steps turned by 108 degrees, not 36."""
    places = [
        sum((n * cmath.exp(3j * math.pi * k / 5) for k, n in enumerate(corner)), 0j)
        for corner in outline(tile)
    ]
    return sum(places, 0j) / len(places)


class PenroseP1Tests(unittest.TestCase):
    def test_tiles_have_unit_sides(self) -> None:
        for kind, count in (
            (P1_PENTAGON_KIND, 5),
            (P1_STAR_KIND, 10),
            (P1_BOAT_KIND, 7),
            (P1_DIAMOND_KIND, 4),
        ):
            points = [position(corner) for corner in outline(Tile(kind, (1, 0, 2, -1), 3))]
            self.assertEqual(len(points), count)
            for index, point in enumerate(points):
                self.assertAlmostEqual(abs(point - points[index - 1]), 1.0)

    def test_every_tile_grows_without_gaps_or_overlaps(self) -> None:
        for start in STARTS:
            for steps in (1, 2, 3):
                with self.subTest(kind=start.kind, diamonds=start.diamonds, steps=steps):
                    polygons = [_polygon(piece) for piece in _grow((start,), steps)]
                    area = sum(polygon.area for polygon in polygons)
                    whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
                    self.assertIsInstance(whole, Polygon)
                    self.assertEqual(len(whole.interiors), 0)
                    self.assertAlmostEqual(whole.area, area, places=1)

    def test_a_star_returns_in_the_middle(self) -> None:
        middle = _polygon(SEED[0]).centroid
        grown = [_polygon(tile).centroid for tile in _grow(SEED, 1) if tile.kind == P1_STAR_KIND]
        self.assertEqual(len(grown), 1)
        self.assertAlmostEqual(grown[0].x, middle.x * PHI**2)
        self.assertAlmostEqual(grown[0].y, middle.y * PHI**2)

    def test_each_patch_continues_the_smaller_ones(self) -> None:
        larger = patch_tiles(5)
        for depth in range(5):
            with self.subTest(depth=depth):
                # The same tiles with the same names, not only the same outlines.
                self.assertLess(set(patch_tiles(depth)), set(lay_over(larger, 5, depth)))

    def test_a_larger_patch_has_no_gaps_or_overlaps(self) -> None:
        tiles = patch_tiles(5)
        sides = Counter(
            (corners[at - 1], corner)
            for corners in map(outline, tiles)
            for at, corner in enumerate(corners)
        )
        self.assertEqual(set(sides.values()), {1})
        # The sides without a tile across are the rim: one ring around the middle star.
        after = {start: end for start, end in sides if (end, start) not in sides}
        rim = [next(iter(after))]
        while (following := after[rim[-1]]) != rim[0]:
            rim.append(following)
        self.assertEqual(len(rim), len(after))
        middle = position(middle_star(5).corner)
        self.assertGreater(min(abs(position(corner) - middle) for corner in rim), 60)

    def test_the_tiling_is_penroses(self) -> None:
        """In internal space, the pentagons that point one way fill a regular pentagon.

        Many rules leave no gaps, but only Penrose's tiling stays inside that pentagon.
        Turning any diamond of the rule around breaks this.
        """
        tiles = _grow(SEED, 5)
        # The patch looks the same after a fifth of a turn, so its middle is the pentagon's.
        middle = _internal(next(tile for tile in _grow(SEED, 1) if tile.kind == P1_STAR_KIND))
        # Growing by phi**2 shrinks internal space by as much.
        middle /= PHI**8
        reach = 1 / (2 * PHI * math.tan(math.pi / 5))
        for up in (0, 1):
            with self.subTest(up=up):
                images = [
                    _internal(tile) - middle
                    for tile in tiles
                    if tile.kind == P1_PENTAGON_KIND and tile.turn % 2 == up
                ]
                sides = [cmath.exp(1j * math.pi * (2 * k + up + 0.5) / 5) for k in range(5)]
                farthest = [
                    max((image * side.conjugate()).real for image in images) for side in sides
                ]
                for side in farthest:
                    self.assertLessEqual(side, reach)
                    self.assertGreater(side, reach * 0.97)


if __name__ == "__main__":
    unittest.main()
