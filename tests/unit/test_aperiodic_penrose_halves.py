from __future__ import annotations

import math
import unittest
from collections import Counter, defaultdict
from collections.abc import Iterable
from types import ModuleType

from backend.simulation import aperiodic_penrose_p2, aperiodic_robinson_triangles
from backend.simulation.aperiodic_family_manifest import (
    DART_KIND,
    KITE_KIND,
    ROBINSON_THICK_KIND,
    ROBINSON_THIN_KIND,
)
from backend.simulation.aperiodic_golden_triangles import DIRECTIONS, Corner, position
from backend.simulation.aperiodic_penrose_halves import Half, direction_of
from backend.simulation.aperiodic_penrose_p2 import build_penrose_p2_patch
from backend.simulation.aperiodic_robinson_triangles import build_robinson_triangles_patch

TILINGS = (aperiodic_penrose_p2, aperiodic_robinson_triangles)

# Conway's seven, by the angles in tenths of a turn. A kite has two of its corners of 72
# degrees at its sides, and the third at its sharp end.
SEVEN_WAYS_TO_MEET = {
    "sun": {"kite end": 5},
    "star": {"dart 2": 5},
    "ace": {"dart 6": 1, "kite side": 2},
    "deuce": {"dart 1": 2, "kite 4": 2},
    "jack": {"dart 1": 2, "kite 4": 1, "kite end": 2},
    "queen": {"dart 2": 1, "kite side": 4},
    "king": {"dart 2": 3, "kite side": 2},
}


def _tiles(tiling: ModuleType, halves: Iterable[Half]) -> dict[tuple[Corner, ...], Half]:
    return {tiling.outline(half): half for half in halves}


def _corner_kinds(tiling: ModuleType, halves: Iterable[Half]) -> set[frozenset[tuple[str, int]]]:
    """The ways in which tiles meet all around a corner: how many there are with each angle."""
    around: defaultdict[Corner, Counter[str]] = defaultdict(Counter)
    turned: Counter[Corner] = Counter()
    for corners, half in _tiles(tiling, halves).items():
        for at, corner in enumerate(corners):
            angle = (
                direction_of(corner, corners[at - 1])
                - direction_of(corner, corners[(at + 1) % len(corners)])
            ) % DIRECTIONS
            name = f"{half.kind} {angle}"
            if name == "kite 2":
                name = "kite end" if at == 0 else "kite side"
            around[corner][name] += 1
            turned[corner] += angle
    return {
        frozenset(meeting.items())
        for corner, meeting in around.items()
        if turned[corner] == DIRECTIONS
    }


class PenroseHalvesTests(unittest.TestCase):
    def test_each_patch_continues_the_one_before(self) -> None:
        for tiling in TILINGS:
            smaller: set[tuple[Corner, ...]] = set()
            for depth in range(8):
                with self.subTest(tiling.__name__, depth=depth):
                    tiles = set(_tiles(tiling, tiling.RULE.halves(depth)))
                    self.assertLess(smaller, tiles)
                    smaller = tiles

    def test_tiles_always_meet_along_whole_sides(self) -> None:
        for tiling in TILINGS:
            for depth in (6, 7):
                with self.subTest(tiling.__name__, depth=depth):
                    tiles = _tiles(tiling, tiling.RULE.halves(depth))
                    sides = Counter(
                        (corners[at - 1], corner)
                        for corners in tiles
                        for at, corner in enumerate(corners)
                    )
                    self.assertEqual(set(sides.values()), {1})
                    # The sides without a tile across are the rim: one ring around the patch.
                    after = {start: end for start, end in sides if (end, start) not in sides}
                    rim = [next(iter(after))]
                    while (following := after[rim[-1]]) != rim[0]:
                        rim.append(following)
                    self.assertEqual(len(rim), len(after))
                    self.assertGreater(min(abs(position(corner)) for corner in rim), 10)

    def test_kites_and_darts_meet_in_the_seven_known_ways(self) -> None:
        found = _corner_kinds(aperiodic_penrose_p2, aperiodic_penrose_p2.RULE.halves(8))
        self.assertEqual(
            found, {frozenset(angles.items()) for angles in SEVEN_WAYS_TO_MEET.values()}
        )

    def test_robinson_triangles_make_whole_rhombs(self) -> None:
        # Two of a kind share the side that cuts their rhomb in half: a thick one's long
        # side, and a thin one's short side.
        tiling = aperiodic_robinson_triangles
        halves = tiling.RULE.halves(7)
        for kind in (ROBINSON_THICK_KIND, ROBINSON_THIN_KIND):
            with self.subTest(kind):
                inside = [
                    half
                    for half in halves
                    if half.kind == kind and max(map(abs, map(position, half[1:]))) < 20
                ]
                self.assertGreater(len(inside), 500)
                others = {
                    (half.second, half.third): tiling.hand(half)
                    for half in halves
                    if half.kind == kind and tiling.hand(half) == "left"
                }
                for half in inside:
                    self.assertIn((half.second, half.third), others)

    def test_boards_have_only_whole_tiles_with_all_their_neighbors_inside(self) -> None:
        for build, kinds, sides in (
            (build_penrose_p2_patch, {KITE_KIND, DART_KIND}, 4),
            (build_robinson_triangles_patch, {ROBINSON_THICK_KIND, ROBINSON_THIN_KIND}, 3),
        ):
            with self.subTest(build.__name__):
                cells = build(6).cells
                self.assertEqual({cell.kind for cell in cells}, kinds)
                inside = [cell for cell in cells if math.hypot(*cell.center) < 9]
                self.assertGreater(len(inside), 300)
                self.assertEqual({len(cell.neighbors) for cell in inside}, {sides})


if __name__ == "__main__":
    unittest.main()
