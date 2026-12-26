from __future__ import annotations

import unittest
from collections import Counter

from shapely import unary_union
from shapely.geometry import Point, Polygon

from backend.simulation.aperiodic_equithirds import (
    Triangle,
    build_equithirds_patch,
    seed_star,
    substitute,
)
from backend.simulation.aperiodic_family_manifest import (
    EQUITHIRDS_EQUILATERAL_KIND,
    EQUITHIRDS_OBTUSE_KIND,
)


def _polygon(triangle: Triangle) -> Polygon:
    return Polygon([(a - b / 2, b * 3**0.5 / 2) for a, b in triangle[1]])


def _squared_sides(triangle: Triangle) -> list[int]:
    corners = triangle[1]
    lengths = []
    for index, (a, b) in enumerate(corners):
        c, d = corners[index - 1]
        p, q = a - c, b - d
        lengths.append(p * p - p * q + q * q)
    return sorted(lengths)


class EquithirdsTests(unittest.TestCase):
    def test_pieces_are_the_two_triangles_and_cover_the_grown_one(self) -> None:
        equilateral: Triangle = (EQUITHIRDS_EQUILATERAL_KIND, ((0, 0), (1, 0), (1, 1)))
        for triangle in (equilateral, seed_star()[0]):
            with self.subTest(kind=triangle[0]):
                pieces = substitute(triangle)
                for piece in pieces:
                    expected = [1, 1, 1] if piece[0] == EQUITHIRDS_EQUILATERAL_KIND else [1, 1, 3]
                    self.assertEqual(_squared_sides(piece), expected)
                polygons = [_polygon(piece) for piece in pieces]
                covered = unary_union(polygons)
                self.assertAlmostEqual(covered.area, 3 * _polygon(triangle).area)
                self.assertAlmostEqual(covered.area, sum(polygon.area for polygon in polygons))
                self.assertAlmostEqual(covered.convex_hull.area, covered.area)

    def test_the_seed_star_grows_around_the_same_corner(self) -> None:
        for depth in range(4):
            with self.subTest(depth=depth):
                at_origin = Counter(
                    cell.kind
                    for cell in build_equithirds_patch(depth).cells
                    if (0.0, 0.0) in cell.vertices
                )
                self.assertEqual(at_origin, {EQUITHIRDS_OBTUSE_KIND: 12})

    def test_larger_patches_keep_every_tile_and_its_name(self) -> None:
        for depth in range(6):
            smaller, larger = (
                {cell.id: (cell.kind, frozenset(cell.vertices)) for cell in patch.cells}
                for patch in (build_equithirds_patch(depth), build_equithirds_patch(depth + 1))
            )
            self.assertLessEqual(smaller.items(), larger.items())

    def test_patch_has_no_gaps(self) -> None:
        # One depth more than the largest board's.
        polygons = [Polygon(cell.vertices) for cell in build_equithirds_patch(6).cells]
        whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
        self.assertIsInstance(whole, Polygon)
        self.assertEqual(len(whole.interiors), 0)
        self.assertAlmostEqual(whole.area, sum(polygon.area for polygon in polygons), places=1)
        # It goes on as far on every side of the middle.
        self.assertGreater(whole.exterior.distance(Point(0, 0)), 26)

    def test_tiles_away_from_the_edge_have_three_neighbors(self) -> None:
        patch = build_equithirds_patch(4)
        reach = max(x for cell in patch.cells for x, _ in cell.vertices) / 2
        inside = [cell for cell in patch.cells if max(map(abs, cell.center)) < reach]
        self.assertGreater(len(inside), 100)
        self.assertEqual({len(cell.neighbors) for cell in inside}, {3})


if __name__ == "__main__":
    unittest.main()
