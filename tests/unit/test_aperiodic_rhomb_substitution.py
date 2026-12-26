from __future__ import annotations

import json
import math
import sys
import unittest
from pathlib import Path

from shapely import unary_union
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.simulation import aperiodic_binary_rhombs as binary
from backend.simulation import aperiodic_goodman_strauss_7_fold as goodman_strauss
from backend.simulation import aperiodic_harriss_9_fold as harriss
from backend.simulation.aperiodic_rhomb_substitution import Rhomb, RhombSubstitution

RULES = (goodman_strauss.RULE, harriss.RULE, binary.RULE)
_FIXTURE_PATH = ROOT / "frontend" / "test-fixtures" / "binary-rhombs-splits.json"


def _polygon(rule: RhombSubstitution, rhomb: Rhomb) -> Polygon:
    return Polygon([(p.real, p.imag) for p in map(rule.position, rule.outline(rhomb))])


class RhombSubstitutionTests(unittest.TestCase):
    def test_exact_turns_match_real_ones(self) -> None:
        for rule in RULES:
            corner = (2, -1, 0, 3, 1, -2)[: len(rule.origin)]
            turned = rule.position(rule.turn(corner, 1))
            angle = math.pi / rule.n
            expected = rule.position(corner) * complex(math.cos(angle), math.sin(angle))
            self.assertAlmostEqual(abs(turned - expected), 0.0)

    def test_rhombs_stand_on_even_directions(self) -> None:
        for rule in RULES:
            for rhomb in (*rule.seed, *(piece for row in rule.children.values() for piece in row)):
                self.assertEqual((rhomb.angle % 2, rhomb.direction % 2), (1, 0))

    def test_every_rhomb_grows_without_gaps_or_overlaps(self) -> None:
        for rule in RULES:
            growth = abs(rule.position(rule.grow((1, *rule.origin[1:])))) ** 2
            for angle in rule.kinds:
                rhombs: tuple[Rhomb, ...] = (Rhomb(angle, rule.origin, 0),)
                area = _polygon(rule, rhombs[0]).area
                for step in (1, 2):
                    with self.subTest(n=rule.n, angle=angle, step=step):
                        rhombs = tuple(
                            piece for rhomb in rhombs for piece in rule.substitute(rhomb)
                        )
                        polygons = [_polygon(rule, rhomb) for rhomb in rhombs]
                        total = sum(polygon.area for polygon in polygons)
                        self.assertAlmostEqual(total, area * growth**step)
                        whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
                        self.assertIsInstance(whole, Polygon)
                        self.assertEqual(len(whole.interiors), 0)
                        self.assertAlmostEqual(whole.area, total, places=2)

    def test_patches_are_nested_and_have_no_gaps(self) -> None:
        for rule in RULES:
            with self.subTest(n=rule.n):
                self.assertLessEqual(set(rule.seed), set(rule.patch(1)))
                polygons = [_polygon(rule, rhomb) for rhomb in rule.patch(2)]
                whole = unary_union([polygon.buffer(1e-6) for polygon in polygons])
                self.assertIsInstance(whole, Polygon)
                self.assertEqual(len(whole.interiors), 0)
                total = sum(polygon.area for polygon in polygons)
                self.assertAlmostEqual(whole.area, total, places=2)

    def test_large_patches_are_complete_around_the_middle(self) -> None:
        # Well past the boards, in exact numbers. Where the corners at a point make up a
        # full turn and no side has more than two tiles, there are no gaps or overlaps.
        # The part without gaps grows as fast as the tiles do, so nothing is out of reach.
        for rule, depth, complete_to in zip(RULES, (3, 3, 6), (49, 55, 43), strict=True):
            with self.subTest(n=rule.n):
                corners: dict[tuple[int, ...], int] = {}
                sides: dict[frozenset[tuple[int, ...]], int] = {}
                for rhomb in rule.patch(depth):
                    outline = rule.outline(rhomb)
                    sizes = (rhomb.angle, rule.n - rhomb.angle) * 2
                    for at, (corner, size) in enumerate(zip(outline, sizes, strict=True)):
                        corners[corner] = corners.get(corner, 0) + size
                        side = frozenset((corner, outline[at - 1]))
                        sides[side] = sides.get(side, 0) + 1
                self.assertEqual(max(sides.values()), 2)
                self.assertEqual(max(corners.values()), 2 * rule.n)
                nearest = min(
                    abs(rule.position(corner))
                    for corner, size in corners.items()
                    if size < 2 * rule.n
                )
                self.assertGreater(nearest, complete_to)

    def test_browser_tests_use_these_splits(self) -> None:
        self.assertEqual(json.loads(_FIXTURE_PATH.read_text()), binary.RULE.describe_splits())

    def test_growth_is_the_published_factor(self) -> None:
        factors = {
            7: 2 + 2 * math.cos(math.pi / 7),
            9: 2 + 2 * math.cos(math.pi / 9),
            5: math.sqrt(2 * (5 + math.sqrt(5))) / 2,
        }
        for rule in RULES:
            grown = rule.position(rule.grow((1, *rule.origin[1:])))
            self.assertAlmostEqual(abs(grown), factors[rule.n])

    def test_corners_in_the_binary_tiling_are_of_one_sort(self) -> None:
        # In tenths of a full turn, the corners at one point are all odd or all even.
        rule = binary.RULE
        corners: dict[tuple[int, ...], list[int]] = {}
        for rhomb in rule.patch(4):
            sizes = (rhomb.angle, rule.n - rhomb.angle) * 2
            for corner, size in zip(rule.outline(rhomb), sizes, strict=True):
                corners.setdefault(corner, []).append(size)
        for sizes_here in corners.values():
            self.assertEqual(len({size % 2 for size in sizes_here}), 1)
            self.assertLessEqual(sum(sizes_here), 2 * rule.n)


if __name__ == "__main__":
    unittest.main()
