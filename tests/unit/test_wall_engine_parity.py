"""Hold the browser's wall engine to the Python engine, board by board and frame by frame.

Runs the TypeScript modules in Node on a fresh export and compares complete
results with the Python commands they stand in for.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from itertools import batched
from pathlib import Path
from typing import Any, ClassVar

from backend.rules import RuleRegistry
from backend.simulation.rule_frame_capabilities import ADJACENCY_FRAME_CAPABILITIES
from backend.simulation.seeding.comparison import board_size_for
from backend.simulation.seeding.request import run_filmstrip_request
from backend.simulation.seeding.shapes import NAMED_PATTERNS
from backend.simulation.topology_catalog import SUPPORTED_GEOMETRIES, geometry_uses_patch_depth
from backend.simulation.topology_preview import build_topology_preview
from tools._common import ROOT_DIR, resolve_node_executable, run_command
from tools.standalone_wall_data import MAX_GRID_SIZE, MIN_GRID_SIZE, write_wall_data

MODULE_DIR = ROOT_DIR / "frontend" / "standalone"
# FEATURED_COMPARE_DEMO in frontend/compare/compare-options.ts.
FEATURED_GEOMETRIES = ("square", "trihexagonal-3-6-3-6", "penrose-p3-rhombs", "hat-monotile")
FEATURED_GRID_SIZE = 22

# Answers every request, or records null where the engine defers to Python.
RUNNER = """
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [moduleDir, dataDir, requestsPath, outputPath] = process.argv.slice(2);
const load = (name) => import(pathToFileURL(`${moduleDir}/${name}.ts`).href);
const engine = await load("wall-engine");
const { boardAt } = await load("wall-boards");
const read = (name) => JSON.parse(readFileSync(`${dataDir}/${name}.json`, "utf8"));
const index = read("index");
const { filmstrips, previews } = JSON.parse(readFileSync(requestsPath, "utf8"));
writeFileSync(outputPath, JSON.stringify({
    filmstrips: filmstrips.map((request) => {
        const tilings = engine.filmstripGeometries(index, request)?.map(read);
        const sizeOf = (tiling) => engine.dimensionFor(tiling, request.grid_size);
        return tilings
            ? engine.runFilmstrip(tilings.map((tiling) => boardAt(tiling, sizeOf(tiling))), request)
            : null;
    }),
    previews: previews.map((request) => {
        if (!engine.previewIsExported(index, request)) {
            return null;
        }
        const tiling = read(request.geometry);
        const dimension = engine.previewDimension(tiling, request);
        return dimension === null
            ? null
            : engine.previewFromBoard(boardAt(tiling, dimension), request);
    }),
}));
"""

# Long enough to overrun the smaller boards, so truncation is covered too.
DENSE_BITS = "".join("1" if (index * index + index // 3) % 7 < 3 else "0" for index in range(600))


def _filmstrip(rule: str, **overrides: object) -> dict[str, Any]:
    return {
        "seed": "",
        "rule": rule,
        "traversal": "bfs",
        "frames": 120,
        "grid_size": FEATURED_GRID_SIZE,
        "geometries": list(FEATURED_GEOMETRIES),
        **overrides,
    }


class WallEngineParityTests(unittest.TestCase):
    rules: ClassVar[list[str]]
    data_dir: ClassVar[Path]

    @classmethod
    def setUpClass(cls) -> None:
        temp_dir = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp_dir.cleanup)
        cls.data_dir = Path(temp_dir.name)
        write_wall_data(cls.data_dir)
        (cls.data_dir / "runner.mjs").write_text(RUNNER, encoding="utf-8")
        registry = RuleRegistry()
        # Every rule the wall offers that needs nothing but adjacency.
        cls.rules = [
            rule.name
            for rule in (registry.get(item["name"]) for item in registry.describe_rules())
            if rule.supports_all_topologies
            and rule.frame_capabilities == ADJACENCY_FRAME_CAPABILITIES
        ]

    def _run_engine(
        self, *, filmstrips: list[dict[str, Any]], previews: list[dict[str, Any]]
    ) -> dict[str, list[Any]]:
        requests_path = self.data_dir / "requests.json"
        output_path = self.data_dir / "output.json"
        requests_path.write_text(
            json.dumps({"filmstrips": filmstrips, "previews": previews}), encoding="utf-8"
        )
        completed = run_command(
            [
                resolve_node_executable(),
                str(self.data_dir / "runner.mjs"),
                str(MODULE_DIR),
                str(self.data_dir),
                str(requests_path),
                str(output_path),
            ],
            capture_output=True,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        result: dict[str, list[Any]] = json.loads(output_path.read_text(encoding="utf-8"))
        return result

    def _assert_filmstrips_match(self, requests: list[dict[str, Any]]) -> None:
        results = self._run_engine(filmstrips=requests, previews=[])["filmstrips"]
        lively = 0
        for request, actual in zip(requests, results, strict=True):
            expected = json.loads(json.dumps(run_filmstrip_request(request)))
            label = f"{request['rule']} {request.get('pattern') or request['seed'][:12]}"
            with self.subTest(label, first=request["geometries"][0]):
                self.assertIsNotNone(actual, "the engine deferred a request it should answer")
                for expected_tiling, actual_tiling in zip(
                    expected["tilings"], actual["tilings"], strict=True
                ):
                    for generation, frames in enumerate(
                        zip(expected_tiling["frames"], actual_tiling["frames"], strict=True)
                    ):
                        self.assertEqual(
                            *frames, f"{expected_tiling['geometry']} generation {generation}"
                        )
                    lively += bool(expected_tiling["frames"][-1])
                self.assertEqual(expected, actual)
        # Boards that all die out would make agreement meaningless.
        self.assertGreater(lively, len(requests))

    def test_every_rule_matches_python_at_every_generation(self) -> None:
        self.assertGreaterEqual(len(self.rules), 5)
        self._assert_filmstrips_match(
            [
                _filmstrip(rule, **seed)
                for rule in self.rules
                for seed in (
                    *({"pattern": pattern} for pattern in NAMED_PATTERNS),
                    {"seed": DENSE_BITS},
                    {"seed": DENSE_BITS, "traversal": "row-major"},
                    {"seed": "01100 11000 01000"},
                )
            ]
        )

    def test_every_tiling_matches_python_at_every_generation(self) -> None:
        self._assert_filmstrips_match(
            [
                _filmstrip(
                    "life-b2-s23",
                    seed=DENSE_BITS,
                    frames=24,
                    grid_size=16,
                    geometries=list(geometries),
                )
                for geometries in batched(SUPPORTED_GEOMETRIES, 6, strict=False)
            ]
        )

    def test_every_tiling_matches_python_across_sizes(self) -> None:
        patterns = list(NAMED_PATTERNS)
        requests: list[dict[str, Any]] = []
        for index, geometry in enumerate(SUPPORTED_GEOMETRIES):
            # A patch tiling has one board; a repeating one is laid out per size.
            sizes = (16,) if geometry_uses_patch_depth(geometry) else (MIN_GRID_SIZE, 9, 16)
            if index % 4 == 0:
                sizes = (*sizes, MAX_GRID_SIZE)
            for offset, grid_size in enumerate(sizes):
                base = {"geometry": geometry, "grid_size": grid_size}
                pattern = patterns[(index + offset) % len(patterns)]
                requests.append({**base, "traversal": "bfs", "pattern": pattern})
                requests.append({**base, "traversal": "row-major"})
            width, height, patch_depth = board_size_for(geometry, 16)
            spec = build_topology_preview(
                {
                    "geometry": geometry,
                    "width": width,
                    "height": height,
                    "patch_depth": patch_depth,
                }
            )["topology_spec"]
            requests.append(
                {
                    "geometry": geometry,
                    **{key: spec[key] for key in ("width", "height", "patch_depth")},
                }
            )
        results = self._run_engine(filmstrips=[], previews=requests)["previews"]
        for request, actual in zip(requests, results, strict=True):
            with self.subTest(request=request):
                self.assertEqual(json.loads(json.dumps(build_topology_preview(request))), actual)

    def test_requests_outside_the_export_are_left_to_python(self) -> None:
        base = _filmstrip("conway", pattern="glider")
        requests = [
            {**base, "rule": "whirlpool"},
            {**base, "rule": "constructor"},
            {**base, "rule": "kagome-life"},
            {**base, "grid_size": MIN_GRID_SIZE - 1},
            {**base, "grid_size": MAX_GRID_SIZE + 1},
            {**base, "grid_size": 16.5},
            {**base, "geometries": ["square", "unknown"]},
            {**base, "geometries": []},
            {**base, "frames": 0},
            {**base, "frames": 241},
            {**base, "pattern": "unknown"},
            {**base, "traversal": "unknown"},
            {**base, "pattern": "", "seed": "  "},
            {**base, "seed": "1" * 4097},
        ]
        previews = [
            {"geometry": "unknown", "grid_size": 16},
            {"geometry": "square", "grid_size": MAX_GRID_SIZE + 1},
            {"geometry": "square", "width": 10, "height": 12, "patch_depth": 4},
            {"geometry": "hat-monotile", "width": 16, "height": 16, "patch_depth": 1},
            {"geometry": "square", "grid_size": 16, "pattern": "unknown"},
        ]
        results = self._run_engine(filmstrips=requests, previews=previews)
        self.assertEqual(results["filmstrips"], [None] * len(requests))
        self.assertEqual(results["previews"], [None] * len(previews))


if __name__ == "__main__":
    unittest.main()
