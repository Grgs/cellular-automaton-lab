"""Hold the browser's wall engine to the Python engine, frame by frame.

Runs ``frontend/standalone/wall-engine.ts`` in Node on freshly exported boards
and compares complete results with the Python commands it stands in for.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from typing import Any, ClassVar

from backend.rules import RuleRegistry
from backend.simulation.rule_frame_capabilities import ADJACENCY_FRAME_CAPABILITIES
from backend.simulation.seeding.request import run_filmstrip_request
from backend.simulation.seeding.shapes import NAMED_PATTERNS
from backend.simulation.topology_preview import build_topology_preview
from tools._common import ROOT_DIR, resolve_node_executable, run_command
from tools.standalone_wall_data import WALL_GEOMETRIES, WALL_GRID_SIZE, write_wall_data

ENGINE_PATH = ROOT_DIR / "frontend" / "standalone" / "wall-engine.ts"
FRAMES = 120

# Answers every request, or records null where the engine defers to Python.
RUNNER = """
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [enginePath, dataDir, requestsPath, outputPath] = process.argv.slice(2);
const engine = await import(pathToFileURL(enginePath).href);
const read = (name) => JSON.parse(readFileSync(`${dataDir}/${name}.json`, "utf8"));
const index = read("index");
const { filmstrips, previews } = JSON.parse(readFileSync(requestsPath, "utf8"));
writeFileSync(outputPath, JSON.stringify({
    filmstrips: filmstrips.map((request) => {
        const geometries = engine.filmstripGeometries(index, request);
        return geometries && engine.runFilmstrip(geometries.map(read), request);
    }),
    previews: previews.map((request) =>
        engine.previewMatchesExport(index, request)
            ? engine.previewFromBoard(read(request.geometry), request)
            : null,
    ),
}));
"""

# Long enough to overrun the smallest board, so truncation is covered too.
DENSE_BITS = "".join("1" if (index * index + index // 3) % 7 < 3 else "0" for index in range(600))


def _filmstrip(rule: str, **seed: str) -> dict[str, Any]:
    return {
        "seed": "",
        "rule": rule,
        "traversal": "bfs",
        "frames": FRAMES,
        "grid_size": WALL_GRID_SIZE,
        "geometries": list(WALL_GEOMETRIES),
        **seed,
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
                str(ENGINE_PATH),
                str(self.data_dir),
                str(requests_path),
                str(output_path),
            ],
            capture_output=True,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        result: dict[str, list[Any]] = json.loads(output_path.read_text(encoding="utf-8"))
        return result

    def test_filmstrips_match_python_at_every_generation(self) -> None:
        self.assertGreaterEqual(len(self.rules), 5)
        requests = [
            _filmstrip(rule, **seed)
            for rule in self.rules
            for seed in (
                *({"pattern": pattern} for pattern in NAMED_PATTERNS),
                {"seed": DENSE_BITS},
                {"seed": DENSE_BITS, "traversal": "row-major"},
                {"seed": "01100 11000 01000"},
            )
        ]
        results = self._run_engine(filmstrips=requests, previews=[])["filmstrips"]

        lively = 0
        for request, actual in zip(requests, results, strict=True):
            expected = json.loads(json.dumps(run_filmstrip_request(request)))
            label = f"{request['rule']} {request.get('pattern') or request['seed'][:12]}"
            with self.subTest(label):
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

    def test_previews_match_python(self) -> None:
        spec_by_geometry = {
            geometry: build_topology_preview({"geometry": geometry, "grid_size": WALL_GRID_SIZE})[
                "topology_spec"
            ]
            for geometry in WALL_GEOMETRIES
        }
        requests: list[dict[str, Any]] = []
        for geometry, spec in spec_by_geometry.items():
            sized = {key: spec[key] for key in ("width", "height", "patch_depth")}
            requests.append({"geometry": geometry, **sized})
            requests.append({"geometry": geometry, "grid_size": WALL_GRID_SIZE, "traversal": "bfs"})
            requests.append({"geometry": geometry, "grid_size": WALL_GRID_SIZE, "pattern": "acorn"})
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
            {**base, "grid_size": WALL_GRID_SIZE + 1},
            {**base, "geometries": ["square", "hex"]},
            {**base, "geometries": []},
            {**base, "frames": 0},
            {**base, "frames": 241},
            {**base, "pattern": "unknown"},
            {**base, "traversal": "unknown"},
            {**base, "pattern": "", "seed": "  "},
            {**base, "seed": "1" * 4097},
        ]
        previews = [
            {"geometry": "hex", "grid_size": WALL_GRID_SIZE},
            {"geometry": "square", "width": 10, "height": 10, "patch_depth": 4},
            {"geometry": "square", "grid_size": WALL_GRID_SIZE, "pattern": "unknown"},
        ]
        results = self._run_engine(filmstrips=requests, previews=previews)
        self.assertEqual(results["filmstrips"], [None] * len(requests))
        self.assertEqual(results["previews"], [None] * len(previews))


if __name__ == "__main__":
    unittest.main()
