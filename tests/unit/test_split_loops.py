"""Hold the tiles the browser works out from a loop of steps to Python's own larger patches."""

from __future__ import annotations

import cmath
import json
import unittest
from functools import cache
from itertools import batched
from typing import Any

from backend.simulation.aperiodic_hat import (
    _META_STEPS,
    _meta_edge_reps,
    _substitution_children,
    meta_place,
)
from backend.simulation.aperiodic_prototiles import build_aperiodic_patch
from backend.simulation.aperiodic_spectre import (
    _SPECTRE_LABELS,
    _pieces_after_two_steps,
)
from backend.simulation.aperiodic_spectre import SPLITS as SPECTRE_SPLITS
from backend.simulation.aperiodic_support import AperiodicPatch
from backend.simulation.aperiodic_turtle import _META_STEPS as _TURTLE_META_STEPS
from backend.simulation.seeding.patches import comparison_patch_depth
from backend.simulation.seeding.request import run_filmstrip_request
from tests.unit.test_wall_engine_parity import WallEngineTestCase, _filmstrip
from tools._common import ROOT_DIR
from tools.standalone_wall_data import SPLIT_LOOPS, patch_cell_counts

# Larger patches than this take too long to build and compare.
MOST_CELLS = 9_000


def _depths_around(geometry: str) -> int:
    """How many depths one time around the loop is."""
    rule: Any = SPLIT_LOOPS[geometry]
    # Spectre splits in two steps at once.
    return len(rule.loop) * (2 if rule.seed(2)[1] == 1 else 1)


@cache
def _patch(geometry: str, depth: int) -> AperiodicPatch:
    return build_aperiodic_patch(geometry, depth)


def _cells_near(geometry: str, depth: int) -> int:
    """About how many cells a patch has that is one time around the loop larger."""
    counts = patch_cell_counts(geometry)
    last = max(counts)
    return round(
        counts[depth] * (counts[last] / counts[last - 2]) ** (_depths_around(geometry) / 2)
    )


def _lay_over(geometry: str, larger: int, smaller: int) -> list[list[complex]]:
    """Return a patch's outlines where it goes on past a smaller one, which is its piece."""
    rule: Any = SPLIT_LOOPS[geometry]
    tile, steps = rule.seed(larger)
    wanted, smaller_steps = rule.seed(smaller)
    for left in range(steps, smaller_steps, -1):
        tile = rule.split(tile, left)[rule.loop[(steps - left) % len(rule.loop)]]
    # Two corners say how far to turn and move it, and another whether to mirror it.
    ours, theirs = (
        [corner - outline[0] for corner in outline]
        for outline in (rule.outlines(tile, larger)[0], rule.outlines(wanted, smaller)[0])
    )
    start = rule.outlines(tile, larger)[0][0]
    end = rule.outlines(wanted, smaller)[0][0]
    hands = [
        max(((corner / corners[1]).imag for corner in corners), key=abs)
        for corners in (ours, theirs)
    ]
    turned = hands[0] * hands[1] > 0
    first = ours[1] if turned else ours[1].conjugate()

    def moved(x: float, y: float) -> complex:
        at = complex(x, y) - start
        return end + (at if turned else at.conjugate()) * theirs[1] / first

    return [[moved(*corner) for corner in cell.vertices] for cell in _patch(geometry, larger).cells]


def _middle(outline: list[complex]) -> complex:
    """The middle of a tile's area, which is inside each of these tiles."""
    area = 0.0
    total = 0j
    for start, end in zip(outline, [*outline[1:], outline[0]], strict=True):
        cross = (start.conjugate() * end).imag
        area += cross
        total += (start + end) * cross
    return total / (3 * area)


class SplitLoopTests(unittest.TestCase):
    def test_places_grow_as_the_rules_say(self) -> None:
        # Tiles this large are never built, so a wrong growth would show only as a gap
        # far from the board.
        for steps, geometry in (
            (_META_STEPS, "hat-monotile"),
            (_TURTLE_META_STEPS, "turtle-monotile"),
        ):
            rule: Any = SPLIT_LOOPS[geometry]
            for meta, pieces in rule.pieces.items():
                for child, piece in zip(_substitution_children(meta), pieces, strict=True):
                    edges = child.dist
                    # Seven growths in all; the edges quadruple each time.
                    for times in range(5):
                        self.assertEqual(rule.grow(piece.place, times), meta_place(edges, steps))
                        edges = tuple(part for edge in edges for part in _meta_edge_reps(edge))
        rule = SPECTRE_SPLITS
        for label in _SPECTRE_LABELS:
            for times in range(5):
                larger = _pieces_after_two_steps(label, times)
                for piece, same in zip(rule.pieces[label], larger, strict=True):
                    self.assertEqual(rule.grow(piece.place, times), same.place)

    def test_browser_tests_use_the_splits_of_pinwheel(self) -> None:
        # The third board, whose tiles are not turned by a round number.
        fixture = ROOT_DIR / "frontend" / "test-fixtures" / "pinwheel-splits.json"
        rule = SPLIT_LOOPS["pinwheel"]
        expected = {**rule.describe_splits(), **rule.describe_start(3)}
        found = json.loads(fixture.read_text(encoding="utf-8"))
        self.assertEqual(found["tiles"], expected["tiles"])
        self.assertEqual(found["growth"], expected["growth"])
        ours, theirs = ([*side["start"][0], *side["shift"]] for side in (found, expected))
        for one, other in zip(ours, theirs, strict=True):
            self.assertAlmostEqual(one, other, 9)


class SplitLoopParityTests(WallEngineTestCase):
    geometries = tuple(SPLIT_LOOPS)

    def _request(self, geometry: str, depth: int, **rest: object) -> dict[str, Any]:
        return {"geometry": geometry, "width": 16, "height": 16, "patch_depth": depth, **rest}

    def test_tiles_past_the_edge_are_those_of_a_larger_patch(self) -> None:
        requests = []
        laid = []
        for geometry in self.geometries:
            around = _depths_around(geometry)
            for depth in patch_cell_counts(geometry):
                if _cells_near(geometry, depth) > MOST_CELLS:
                    continue
                outlines = _lay_over(geometry, depth + around, depth)
                middles = [_middle(outline) for outline in outlines]
                laid.append((_patch(geometry, depth + around), outlines))
                points = [[at.real, at.imag] for at in middles]
                requests.append(self._request(geometry, depth, points=points))
        self.assertEqual({request["geometry"] for request in requests}, set(self.geometries))
        for request, (patch, outlines), actual in zip(
            requests, laid, self._run_engine(tiles=requests)["tiles"], strict=True
        ):
            geometry, depth = request["geometry"], request["patch_depth"]
            with self.subTest(geometry, depth=depth):
                keys = actual["keys"]
                self.assertEqual(len(set(keys)), len(patch.cells))
                # At least one of the board's large tiles is a part of it.
                self.assertGreaterEqual(2 * actual["on_board"], patch_cell_counts(geometry)[depth])
                self.assertGreater(len(keys), 3 * actual["on_board"])
                # Each tile's name leads back to it.
                self._assert_same(actual["named"], keys)
                self._assert_same(actual["kinds"], [cell.kind for cell in patch.cells])
                farthest = max(
                    min(abs(corner - complex(*other)) for other in found)
                    for outline, found in zip(outlines, actual["outlines"], strict=True)
                    for corner in outline
                )
                self.assertLess(farthest, 1e-5)
                key_by_id = {cell.id: key for cell, key in zip(patch.cells, keys, strict=True)}
                in_patch = set(keys)
                wrong = sum(
                    {key_by_id[other] for other in cell.neighbors} != in_patch & set(found)
                    for cell, found in zip(patch.cells, actual["neighbors"], strict=True)
                )
                self.assertEqual(wrong, 0)

    def test_every_board_goes_on_without_gaps_on_every_side(self) -> None:
        requests = []
        for geometry in self.geometries:
            for depth in patch_cell_counts(geometry):
                board = [
                    _middle([complex(*at) for at in cell.vertices])
                    for cell in _patch(geometry, depth).cells
                ]
                far = [
                    10.0**power * cmath.exp(1j * (angle + power))
                    for power in range(1, 6)
                    for angle in range(60)
                ]
                requests += [
                    self._request(geometry, depth, points=[[at.real, at.imag] for at in points])
                    for points in (board, far)
                ]
        for request, (on_board, past_it) in zip(
            requests[::2],
            batched(self._run_engine(tiles=requests)["tiles"], 2, strict=True),
            strict=True,
        ):
            geometry, depth = request["geometry"], request["patch_depth"]
            with self.subTest(geometry, depth=depth):
                self.assertEqual(on_board["on_board"], patch_cell_counts(geometry)[depth])
                # There is a tile at each point, and its name leads back to it.
                self.assertGreaterEqual(min(past_it["keys"]), 0)
                self._assert_same(past_it["named"], past_it["keys"])

    def test_names_of_tiles_past_the_edge_stay_as_they_are(self) -> None:
        # Links and pattern files hold them.
        names = {
            request["geometry"]: found["names"][0]
            for requests in [
                [self._request(geometry, 1, points=[[1000, 1000]]) for geometry in self.geometries]
            ]
            for request, found in zip(
                requests, self._run_engine(tiles=requests)["tiles"], strict=True
            )
        }
        self.assertEqual(
            names,
            {
                "chair": "chair:1:p1001000000:p1000000000",
                "girih": "girih-bowtie:2:489:469:592:168",
                "hat-monotile": "hat:P1:5:p998800000:p1001402495",
                "l-tetromino": "l-tetromino:m1:p1000000000:p1000000000",
                "p-pentomino": "p-pentomino:m3:p1001000000:p1000000000",
                "pinwheel": "pinwheel:left:p999533119:p999985103",
                "pinwheel-2-1": "pinwheel-2-1:left:p1000035551:p1000807816",
                "shield": "shield:3:1:p999749811:p999749811",
                "spectre": "spectre:8:p999607510:p1002786311",
                "sphinx": "sphinx:5:p999500000:p1001991392",
                "sphinx-compact-pair": "sphinx:m0:p999000000:p999393316",
                "sphinx-wide-pair": "sphinx:m3:p1001000000:p1001125367",
                "turtle-monotile": "turtle:P0:5:p998354085:p997040000",
            },
        )

    def test_a_drawing_runs_past_the_edge(self) -> None:
        # The browser's board is once around the loop smaller than the one Python runs on.
        requests = []
        for geometry in self.geometries:
            usual = comparison_patch_depth(geometry)
            smaller = usual % _depths_around(geometry)
            points = [
                [at.real, at.imag] for at in map(_middle, _lay_over(geometry, usual, smaller))
            ]
            requests.append(self._request(geometry, smaller, points=points))
        planes = []
        expected = []
        for request, found in zip(requests, self._run_engine(tiles=requests)["tiles"], strict=True):
            geometry = request.pop("geometry")
            cells = _patch(geometry, comparison_patch_depth(geometry)).cells
            names = {cell.id: name for cell, name in zip(cells, found["names"], strict=True)}
            in_patch = set(found["keys"])
            inside = {
                cell.id
                for cell, near in zip(cells, found["neighbors"], strict=True)
                if in_patch.issuperset(near)
            }
            del request["points"]
            for rule, seed in (("life-b2-s23", "110111"), ("wireworld", "32101")):
                result = run_filmstrip_request(
                    _filmstrip(rule, seed=seed, geometries=[geometry], grid_size=16, frames=16)
                )
                frames: list[dict[str, int]] = []
                for frame in result["tilings"][0]["frames"]:
                    if not frame.keys() <= inside:
                        break
                    frames.append({names[cell]: state for cell, state in frame.items()})
                self.assertGreaterEqual(len(frames), 3, f"{rule} on {geometry}")
                expected.append(frames)
                planes.append(
                    {
                        **request,
                        "geometry": geometry,
                        "rule": rule,
                        "cells": frames[0],
                        "generations": len(frames),
                    }
                )
        for plane, frames, actual in zip(
            planes, expected, self._run_engine(planes=planes)["planes"], strict=True
        ):
            with self.subTest(plane["rule"], geometry=plane["geometry"]):
                self._assert_same(frames, actual)


if __name__ == "__main__":
    unittest.main()
