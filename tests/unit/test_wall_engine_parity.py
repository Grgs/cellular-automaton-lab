"""Hold the browser's wall engine to the Python engine, board by board and frame by frame.

Runs the TypeScript modules in Node on a fresh export and compares complete
results with the Python commands they stand in for.
"""

from __future__ import annotations

import json
import math
import tempfile
import unittest
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from itertools import batched, compress, islice
from pathlib import Path
from typing import Any, ClassVar

from shapely import STRtree, union_all
from shapely.geometry import Polygon

from backend.rules import RuleRegistry
from backend.simulation import (
    aperiodic_ammann_a3,
    aperiodic_danzer_7_fold,
    aperiodic_penrose_p1,
)
from backend.simulation.aperiodic_prototiles import build_aperiodic_patch
from backend.simulation.aperiodic_support import AperiodicPatch
from backend.simulation.periodic_face_tilings import PERIODIC_FACE_TILING_GEOMETRIES
from backend.simulation.periodic_neighbor_maps import installed_neighbor_map
from backend.simulation.seeding.comparison import MAX_BOARD_CELLS, board_size_for
from backend.simulation.seeding.patches import comparison_patch_depth
from backend.simulation.seeding.request import run_filmstrip_request
from backend.simulation.seeding.shapes import NAMED_PATTERNS
from backend.simulation.topology_catalog import (
    SUPPORTED_GEOMETRIES,
    geometry_uses_patch_depth,
    get_topology_variant_for_geometry,
)
from backend.simulation.topology_preview import build_topology_preview
from tools._common import ROOT_DIR, resolve_node_executable, run_command
from tools.standalone_wall_data import (
    LINE_GRID_TILINGS,
    MAX_GRID_SIZE,
    MIN_GRID_SIZE,
    SPLIT_STARTS,
    SPLIT_TILINGS,
    WINDOW_TILINGS,
    patch_cell_counts,
    patch_depths,
    write_wall_data,
)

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
const { boardAt, touchingNeighbors } = await load("wall-boards");
const { createBoardCopies } = await load("wall-copies");
const { createGridTiles } = await load("wall-grids");
const { createRepeatingPlane, createTiledPlane, planeCells } = await load("wall-plane");
const { createWindowTiles } = await load("wall-windows");
const { createSplitTiles } = await load("wall-splits");
const read = (name) => JSON.parse(readFileSync(`${dataDir}/${name}.json`, "utf8"));
const board = (tiling, size) => boardAt(read(engine.tilingFileFor(tiling, size)), size);
const index = read("index");
const { filmstrips, previews, touching, copies, planes, tiles } = JSON.parse(readFileSync(requestsPath, "utf8"));
const planeFor = ({ corner_neighbors, ...request }) => {
    const tiling = read(request.geometry);
    const shown = board(tiling, engine.previewSize(tiling, request));
    const { repeats, grids, windows, splits } = shown;
    const preview = {
        ...engine.previewFromBoard(shown, request),
        repeats, grids, windows, splits, corner_neighbors,
    };
    return repeats
        ? createRepeatingPlane(preview, createBoardCopies(preview))
        : createTiledPlane(
            preview,
            createGridTiles(preview) ?? createWindowTiles(preview) ?? createSplitTiles(preview),
        );
};
writeFileSync(outputPath, JSON.stringify({
    filmstrips: filmstrips.map((request) => {
        const tilings = engine.filmstripGeometries(index, request)?.map(read);
        const sizes = tilings?.map((tiling) => engine.boardSizeFor(tiling, request));
        if (!sizes?.every(Boolean)) {
            return null;
        }
        const boards = tilings.map((tiling, at) => board(tiling, sizes[at]));
        for (const { geometry, cells } of boards) {
            // What the wall's limit is counted from, before any board is built.
            const size = request.board_sizes?.[geometry];
            const counted = engine.countCells(index.cells[geometry], request.grid_size, size);
            if (counted !== cells.length) {
                throw new Error(`${geometry}: counted ${counted} of ${cells.length} cells`);
            }
        }
        return engine.runFilmstrip(index, boards, request);
    }),
    previews: previews.map((request) => {
        if (!engine.previewIsExported(index, request)) {
            return null;
        }
        const tiling = read(request.geometry);
        const size = engine.previewSize(tiling, request);
        return size === null ? null : engine.previewFromBoard(board(tiling, size), request);
    }),
    touching: touching.map((request) => {
        const tiling = read(request.geometry);
        return touchingNeighbors(board(tiling, engine.previewSize(tiling, request)));
    }),
    copies: copies.map(({ corner_neighbors: corners, ...request }) => {
        const tiling = read(request.geometry);
        const shown = board(tiling, engine.previewSize(tiling, request));
        const { cells, repeats, topology_spec } = shown;
        const neighbors = corners ? touchingNeighbors(shown) : shown.neighbors;
        const found = createBoardCopies({ neighbors, repeats, topology_spec });
        return found && {
            period: found.period,
            ids: cells.map(([id]) => id),
            groups: cells.map((_, cell) => found.of(cell)),
            neighbors: found.neighbors,
            across: found.across,
            down: found.down,
        };
    }),
    planes: planes.map(({ rule, cells, generations, ...request }) => {
        const plane = planeFor(request);
        const stepper = engine.stepperFor(rule);
        let live = planeCells(
            Object.entries(cells).map(([id, state]) => [plane.keyOf(id), state]),
        );
        return Array.from({ length: generations }, (_, generation) => {
            live = generation === 0 ? live : plane.step(live, stepper);
            return Object.fromEntries(
                Array.from(live.keys, (key, at) => [plane.idOf(key), live.states[at]]),
            );
        });
    }),
    tiles: tiles.map(({ ids, points, ...request }) => {
        const plane = planeFor(request);
        const keys = ids?.map((id) => plane.keyOf(id) ?? null)
            ?? points.map(([x, y]) => plane.tiles.at(x, y));
        return {
            keys,
            on_board: keys.filter((key) => plane.indexOf(key) !== undefined).length,
            named: keys.map((key) => plane.keyOf(plane.idOf(key))),
            names: keys.map(plane.idOf),
            kinds: keys.map(plane.tiles.kindOf),
            outlines: keys.map((key) => plane.tiles.outlineOf(key).map(({ x, y }) => [x, y])),
            neighbors: keys.map(plane.neighborsOf),
        };
    }),
}));
"""

# Long enough to overrun the smaller boards, so truncation is covered too.
DENSE_BITS = "".join("1" if (index * index + index // 3) % 7 < 3 else "0" for index in range(600))
# Digits above 1 are a multi-state rule's other states, and live cells elsewhere.
STATE_DIGITS = "".join(str((index * 7 + index // 5) % 5) for index in range(90))
# Fills the largest of these boards, all but a few cells: no other seed here surrounds
# a WireWorld conductor with 7 heads, or a dead cell with 11 live ones.
CROWDED_DIGITS = ("1" * 12 + "0" + "1" * 8 + "3") * 180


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


def _touching_counts(geometry: str) -> set[int]:
    """How many cells touch each cell of a periodic tiling, from its exact neighbor map."""
    tiling = installed_neighbor_map(geometry)
    around_corner = tiling.dual()

    def orbit(permutation: tuple[int, ...], start: int) -> list[int]:
        darts = [start]
        while (following := permutation[darts[-1]]) != start:
            darts.append(following)
        return darts

    # Of the cells around a corner, all but the cell itself and two neighbors only touch it there.
    return {
        len(cell) + sum(len(orbit(around_corner.turn, dart)) - 3 for dart in cell)
        for cell in (orbit(tiling.turn, start) for start in range(len(tiling.turn)))
    }


def _touching_cells(preview: Mapping[str, Any]) -> list[list[int]]:
    """Every cell's neighbors when corners count too, by the gap between outlines."""
    outlines = [
        Polygon([(vertex["x"], vertex["y"]) for vertex in cell["vertices"]])
        for cell in preview["cells"]
    ]
    touching: list[list[int]] = [[] for _ in outlines]
    pairs = STRtree(outlines).query(outlines, predicate="dwithin", distance=1e-4)
    for cell, other in zip(*pairs.tolist(), strict=True):
        if cell != other:
            touching[cell].append(other)
    return [sorted(row) for row in touching]


def _surrounded(outlines: Sequence[Sequence[tuple[float, float]]]) -> list[bool]:
    """Whether each cell has others along all of its sides, by the edge of them all."""
    tiles = [Polygon(outline) for outline in outlines]
    edge = union_all(tiles, grid_size=1e-6).boundary
    reached = set(STRtree(tiles).query(edge, predicate="dwithin", distance=1e-4).tolist())
    return [
        at not in reached or tile.boundary.intersection(edge.buffer(1e-4)).length < 1e-2
        for at, tile in enumerate(tiles)
    ]


def _names_on_smaller(generator: Any, depth: int, smaller_depth: int) -> dict[str, str]:
    """What the cells of a board are called on a smaller one, which lies elsewhere."""
    tiles = generator.patch_tiles(depth)
    laid_over = generator.lay_over(tiles, depth, smaller_depth)
    return dict(zip(map(generator.cell_id, tiles), map(generator.cell_id, laid_over), strict=True))


def _unit_place(cell_id: str) -> tuple[str, int, int]:
    """A cell's tile in the repeating unit, and the unit's column and row."""
    tile, column, row = cell_id.rsplit(":", 2)
    return tile, int(column), int(row)


class WallEngineTestCase(unittest.TestCase):
    # The tilings a class needs; exporting all of them takes a minute.
    geometries: ClassVar[Sequence[str]] = SUPPORTED_GEOMETRIES
    # Every rule, with the tilings to run it on.
    rules: ClassVar[dict[str, list[str]]]
    data_dir: ClassVar[Path]

    @classmethod
    def setUpClass(cls) -> None:
        temp_dir = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp_dir.cleanup)
        cls.data_dir = Path(temp_dir.name)
        write_wall_data(cls.data_dir, cls.geometries)
        (cls.data_dir / "runner.mjs").write_text(RUNNER, encoding="utf-8")
        registry = RuleRegistry()
        cls.rules = {}
        for rule in (registry.get(item["name"]) for item in registry.describe_rules()):
            families = rule.compatible_tiling_families
            cls.rules[rule.name] = [
                geometry
                for geometry in (SUPPORTED_GEOMETRIES if families else FEATURED_GEOMETRIES)
                if not families
                or get_topology_variant_for_geometry(geometry).tiling_family in families
            ]

    def _run_engine(
        self,
        *,
        filmstrips: list[dict[str, Any]] | None = None,
        previews: list[dict[str, Any]] | None = None,
        touching: list[dict[str, Any]] | None = None,
        copies: list[dict[str, Any]] | None = None,
        planes: list[dict[str, Any]] | None = None,
        tiles: list[dict[str, Any]] | None = None,
    ) -> dict[str, list[Any]]:
        requests_path = self.data_dir / "requests.json"
        output_path = self.data_dir / "output.json"
        requests_path.write_text(
            json.dumps(
                {
                    "filmstrips": filmstrips or [],
                    "previews": previews or [],
                    "touching": touching or [],
                    "copies": copies or [],
                    "planes": planes or [],
                    "tiles": tiles or [],
                }
            ),
            encoding="utf-8",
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

    def _assert_same(self, expected: object, actual: object) -> None:
        # assertEqual would spend many minutes formatting the difference between whole boards.
        self.assertTrue(expected == actual, "the browser and Python results differ")


class WallEngineParityTests(WallEngineTestCase):
    def _assert_filmstrips_match(
        self, requests: list[dict[str, Any]], *, lively_boards: int | None = None
    ) -> None:
        results = self._run_engine(filmstrips=requests)["filmstrips"]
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
                self._assert_same(expected, actual)
        # Boards that all die out would make agreement meaningless.
        self.assertGreater(lively, len(requests) if lively_boards is None else lively_boards)

    def test_every_rule_matches_python_at_every_generation(self) -> None:
        self.assertGreaterEqual(len(self.rules), 15)
        seeds: tuple[dict[str, Any], ...] = (
            *({"pattern": pattern} for pattern in NAMED_PATTERNS),
            {"seed": DENSE_BITS},
            {"seed": DENSE_BITS, "traversal": "row-major"},
            {"seed": "01100 11000 01000"},
            {"seed": STATE_DIGITS},
            {"seed": CROWDED_DIGITS, "frames": 12},
        )
        self._assert_filmstrips_match(
            [
                _filmstrip(rule, geometries=geometries, **seed)
                for rule, geometries in self.rules.items()
                for seed in seeds
            ]
            + [
                # Boards too small for the seed: some of its cells land together.
                _filmstrip("conway", pattern="acorn", grid_size=MIN_GRID_SIZE),
                _filmstrip("conway", seed="000"),
                _filmstrip(
                    "life-b2-s23", pattern="acorn", frames=240, geometries=["square", "hex"]
                ),
            ]
        )

    def test_whirlpool_matches_python_at_every_generation(self) -> None:
        # The one rule that reads directions from the middle of the board, so on every
        # tiling, on square boards of several sizes, and on one of its own size.
        batches = list(batched(SUPPORTED_GEOMETRIES, 6, strict=False))
        seeds: tuple[dict[str, Any], ...] = (
            {"seed": STATE_DIGITS},
            {"seed": DENSE_BITS},
            {"pattern": "r-pentomino"},
        )
        requests = [
            _filmstrip(
                "whirlpool",
                frames=40,
                grid_size=16,
                geometries=list(geometries),
                **seeds[index % len(seeds)],
            )
            for index, geometries in enumerate(batches)
        ]
        requests += [
            _filmstrip("whirlpool", seed=STATE_DIGITS, grid_size=grid_size)
            for grid_size in (MIN_GRID_SIZE, 9, MAX_GRID_SIZE)
        ]
        requests.append(
            _filmstrip(
                "whirlpool",
                seed=STATE_DIGITS,
                geometries=["square", "hex"],
                board_sizes={"hex": {"width": 23, "height": 11}},
            )
        )
        requests.append(_filmstrip("whirlpool", seed=STATE_DIGITS, frames=200, grid_size=16))
        self._assert_filmstrips_match(requests, lively_boards=len(requests))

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
            sizes: tuple[int, ...] = (
                (16,) if geometry_uses_patch_depth(geometry) else (MIN_GRID_SIZE, 9, 16)
            )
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
        results = self._run_engine(previews=requests)["previews"]
        for request, actual in zip(requests, results, strict=True):
            with self.subTest(request=request):
                self._assert_same(json.loads(json.dumps(build_topology_preview(request))), actual)

    def test_boards_of_their_own_size_match_python(self) -> None:
        # What an opened pattern asks for: any width and height, not only a square.
        requests: list[dict[str, Any]] = []
        for geometry in SUPPORTED_GEOMETRIES:
            # A few tilings repeat in units of 100 cells, so 17 by 10 would be too many.
            largest, _, patch_depth = board_size_for(geometry, MAX_GRID_SIZE)
            size = {
                "width": min(17, largest),
                "height": min(10, largest - 1),
                **({} if patch_depth is None else {"patch_depth": patch_depth}),
            }
            requests.append(
                _filmstrip(
                    "life-b2-s23",
                    seed=DENSE_BITS,
                    frames=12,
                    geometries=[geometry],
                    board_sizes={geometry: size},
                )
            )
        self._assert_filmstrips_match(requests, lively_boards=len(requests) // 2)

        previews = [
            {"geometry": geometry, "traversal": "bfs", **request["board_sizes"][geometry]}
            for request in requests
            for geometry in request["geometries"]
        ]
        # A board opened at the size the wall gives it, with no patch depth to name.
        grids = [g for g in SUPPORTED_GEOMETRIES if not geometry_uses_patch_depth(g)]
        for geometry in grids[::7]:
            width, height, _ = board_size_for(geometry, 16)
            previews.append(
                {"geometry": geometry, "traversal": "bfs", "width": width, "height": height}
            )
        results = self._run_engine(previews=previews)["previews"]
        for request, actual in zip(previews, results, strict=True):
            with self.subTest(geometry=request["geometry"]):
                expected = json.loads(json.dumps(build_topology_preview(request)))
                # Only a cache key, which the browser cannot hash the way Python does.
                for preview in (expected, actual):
                    preview.pop("topology_revision")
                self._assert_same(expected, actual)

    def test_other_patch_depths_match_python(self) -> None:
        # What an old link may name: any depth whose board a comparison accepts.
        patches = [g for g in SUPPORTED_GEOMETRIES if geometry_uses_patch_depth(g)]
        filmstrips: list[dict[str, Any]] = []
        previews: list[dict[str, Any]] = []
        for index, geometry in enumerate(patches):
            depths = patch_depths(geometry)
            self.assertIn(comparison_patch_depth(geometry), depths, geometry)
            width, height, _ = board_size_for(geometry, 16)
            # The shallowest, and in turn the deepest or one between.
            for depth in {depths[0], depths[-1] if index % 2 else depths[len(depths) // 2]}:
                if depth == comparison_patch_depth(geometry):
                    continue
                size = {"width": width, "height": height, "patch_depth": depth}
                previews.append({"geometry": geometry, "traversal": "bfs", **size})
                filmstrips.append(
                    _filmstrip(
                        "life-b2-s23",
                        seed=DENSE_BITS,
                        frames=8,
                        geometries=[geometry],
                        board_sizes={geometry: size},
                    )
                )
        self.assertGreater(len(filmstrips), len(patches))
        self._assert_filmstrips_match(filmstrips, lively_boards=len(filmstrips) // 3)
        results = self._run_engine(previews=previews)["previews"]
        for request, actual in zip(previews, results, strict=True):
            with self.subTest(geometry=request["geometry"], depth=request["patch_depth"]):
                expected = json.loads(json.dumps(build_topology_preview(request)))
                self.assertLessEqual(len(expected["cells"]), MAX_BOARD_CELLS)
                self._assert_same(expected, actual)

    def test_corner_neighbors_are_the_tiles_that_touch(self) -> None:
        # The browser matches corners by position; Shapely measures the gap between outlines.
        requests = [{"geometry": geometry, "grid_size": 9} for geometry in SUPPORTED_GEOMETRIES]
        results = self._run_engine(touching=requests)["touching"]
        for request, actual in zip(requests, results, strict=True):
            geometry = request["geometry"]
            with self.subTest(geometry=geometry):
                preview = build_topology_preview(request)
                self._assert_same(_touching_cells(preview), actual)
                if geometry in PERIODIC_FACE_TILING_GEOMETRIES:
                    # Cells away from the board's edge have the exact pattern's counts.
                    counts = {len(row) for row in actual}
                    self.assertLessEqual(_touching_counts(geometry), counts)
                    self.assertEqual(max(_touching_counts(geometry)), max(counts))

    def test_a_kaleidoscope_board_has_the_neighbors_of_the_endless_tiling(self) -> None:
        # Tiles in the middle of a larger board from Python have all their neighbors.
        middle = range(2, 4)
        # Rows of these alternate, and two rows do not show every neighbor.
        too_small = {("cairo-pentagonal", MIN_GRID_SIZE), ("type-3-pentagonal", MIN_GRID_SIZE)}
        requests_by_geometry = {
            geometry: [
                {"geometry": geometry, "grid_size": size, "corner_neighbors": corners}
                for corners in (False, True)
                for size in (MIN_GRID_SIZE, 3, 5, 16)
            ]
            for geometry in SUPPORTED_GEOMETRIES
        }
        every_result = iter(
            self._run_engine(copies=[r for rs in requests_by_geometry.values() for r in rs])[
                "copies"
            ]
        )
        for geometry, requests in requests_by_geometry.items():
            results = [next(every_result) for _ in requests]
            if geometry_uses_patch_depth(geometry):
                self.assertEqual(results, [None] * len(requests), geometry)
                continue
            preview = build_topology_preview({"geometry": geometry, "width": 6, "height": 6})
            places = [_unit_place(cell["id"]) for cell in preview["cells"]]
            centers = {
                place: (cell["center"]["x"], cell["center"]["y"])
                for place, cell in zip(places, preview["cells"], strict=True)
            }
            areas = {
                cell["id"].rsplit(":", 2)[0]: Polygon(
                    [(vertex["x"], vertex["y"]) for vertex in cell["vertices"]]
                ).area
                for cell in preview["cells"]
            }
            touching = _touching_cells(preview)
            for request, actual in zip(requests, results, strict=True):
                if (geometry, request["grid_size"]) in too_small:
                    self.assertIsNone(actual, geometry)
                    continue
                corners = request["corner_neighbors"]
                neighbors = touching if corners else preview["neighbors"]
                # By tile and by odd or even unit: some tilings alternate.
                steps = {
                    (tile, x % 2, y % 2): [
                        (places[other][0], places[other][1] - x, places[other][2] - y)
                        for other in neighbors[index]
                    ]
                    for index, (tile, x, y) in enumerate(places)
                    if x in middle and y in middle
                }
                columns, rows = actual["period"]
                board = [_unit_place(cell_id) for cell_id in actual["ids"]]
                kinds = [(tile, x % columns, y % rows) for tile, x, y in board]
                expected: dict[tuple[str, int, int], list[tuple[str, int, int]]] = {}
                wrong: list[str] = []
                for cell, (tile, x, y) in enumerate(board):
                    # Every copy of a cell has the same expected neighbors.
                    if kinds[cell] not in expected:
                        expected[kinds[cell]] = sorted(
                            (other, (x + dx) % columns, (y + dy) % rows)
                            for other, dx, dy in steps[tile, x % 2, y % 2]
                        )
                    found = sorted(kinds[other] for other in actual["neighbors"][cell])
                    if found != expected[kinds[cell]]:
                        wrong.append(actual["ids"][cell])
                groups: dict[tuple[str, int, int], list[int]] = {}
                for cell, name in enumerate(kinds):
                    groups.setdefault(name, []).append(cell)
                with self.subTest(request=request):
                    self.assertEqual(wrong, [])
                    self._assert_same([groups[name] for name in kinds], actual["groups"])
                    # The blocks lie as far apart as Python puts their tiles, going by
                    # two units each way, after which every tiling repeats. They leave
                    # no gaps: one has the area of the space between two.
                    across, (sideways, down) = actual["across"], actual["down"]
                    gaps = [
                        math.dist(centers[other], (center[0] + dx, center[1] + dy))
                        for (tile, x, y), center in centers.items()
                        for other, dx, dy in (
                            ((tile, x + 2, y), across * 2 / columns, 0),
                            ((tile, x, y + 2), sideways * 2 / rows, down * 2 / rows),
                        )
                        if other in centers
                    ]
                    self.assertGreater(len(gaps), 0)
                    self.assertLess(max(gaps), 1e-6)
                    area = sum(areas[tile] for tile, _, _ in groups)
                    self.assertAlmostEqual(area / (across * down), 1, 6)

    def test_a_drawing_without_an_edge_runs_as_on_a_larger_board(self) -> None:
        # The browser knows only a small board, and starts with cells around its corner.
        # Python runs them in the middle of a large one, for as long as they stay there.
        def moved(cells: Mapping[str, int], by: int) -> dict[str, int]:
            places = {_unit_place(cell_id): state for cell_id, state in cells.items()}
            return {f"{tile}:{x - by}:{y - by}": state for (tile, x, y), state in places.items()}

        periodic = [name for name in SUPPORTED_GEOMETRIES if not geometry_uses_patch_depth(name)]
        # A wave reaches every neighbor there is, on any tiling.
        runs = [("penrose-greenberg-hastings", geometry, "1") for geometry in periodic] + [
            (rule, geometry, "32101" if rule == "wireworld" else "110111")
            for rule, geometries in self.rules.items()
            for geometry in geometries
            if geometry in periodic and rule != "whirlpool"
        ]
        requests: list[dict[str, Any]] = []
        expected: list[list[dict[str, int]]] = []
        for rule, geometry, seed in runs:
            result = run_filmstrip_request(
                _filmstrip(rule, seed=seed, geometries=[geometry], grid_size=16, frames=8)
            )
            tiling = result["tilings"][0]
            side = tiling["topology_spec"]["width"]
            inside = range(2, side - 2)
            frames: list[dict[str, int]] = []
            for frame in tiling["frames"]:
                if not all(x in inside and y in inside for _, x, y in map(_unit_place, frame)):
                    break
                # An even distance, after which every tiling repeats.
                frames.append(moved(frame, side // 4 * 2))
            self.assertGreaterEqual(len(frames), 3, f"{rule} on {geometry}")
            requests.append(
                {
                    "rule": rule,
                    "geometry": geometry,
                    "grid_size": 4,
                    "cells": frames[0],
                    "generations": len(frames),
                }
            )
            expected.append(frames)
        results = self._run_engine(planes=requests)["planes"]
        for request, frames, actual in zip(requests, expected, results, strict=True):
            with self.subTest(request["rule"], geometry=request["geometry"]):
                self._assert_same(frames, actual)
        self.assertGreater(sum(len(frames[-1]) > 4 for frames in expected), len(periodic) // 2)
        # Some of the cells were on units that the small board does not have.
        off_board = [min(_unit_place(cell)[1:]) < 0 for frame in expected for cell in frame[-1]]
        self.assertGreater(sum(off_board), len(off_board) // 4)

    def test_requests_outside_the_export_are_left_to_python(self) -> None:
        base = _filmstrip("conway", pattern="glider")
        requests = [
            {**base, "rule": "constructor"},
            # Made for other tilings than the square grid.
            {**base, "rule": "kagome-life"},
            {**base, "grid_size": MIN_GRID_SIZE - 1},
            {**base, "grid_size": MAX_GRID_SIZE + 1},
            {**base, "grid_size": 16.5},
            {**base, "geometries": ["square", "unknown"]},
            {**base, "geometries": []},
            # More cells than a wall can have.
            {**base, "grid_size": MAX_GRID_SIZE, "geometries": list(SUPPORTED_GEOMETRIES[:8])},
            {**base, "frames": 0},
            {**base, "frames": 241},
            {**base, "pattern": "unknown"},
            {**base, "traversal": "unknown"},
            {**base, "pattern": "", "seed": "  "},
            {**base, "seed": "1" * 10001},
            {**base, "board_sizes": {"square": {"width": 251, "height": 9}}},
            {**base, "board_sizes": {"square": {"width": 101, "height": 100}}},
            {
                **base,
                # Past the largest board a comparison accepts.
                "board_sizes": {"hat-monotile": {"width": 9, "height": 9, "patch_depth": 4}},
            },
        ]
        previews = [
            {"geometry": "unknown", "grid_size": 16},
            {"geometry": "square", "grid_size": MAX_GRID_SIZE + 1},
            {"geometry": "square", "width": 10, "height": 251, "patch_depth": 4},
            {"geometry": "hat-monotile", "width": 16, "height": 16, "patch_depth": 4},
            {"geometry": "hat-monotile", "width": 16, "height": 16, "patch_depth": 1.5},
            {"geometry": "square", "grid_size": 16, "pattern": "unknown"},
        ]
        results = self._run_engine(filmstrips=requests, previews=previews)
        self.assertEqual(results["filmstrips"], [None] * len(requests))
        self.assertEqual(results["previews"], [None] * len(previews))


class ComputedTilingParityTests(WallEngineTestCase):
    geometries = (*LINE_GRID_TILINGS, *WINDOW_TILINGS, *SPLIT_TILINGS)
    # Where two depths more than the board's is not much larger. The first gaps of
    # windows that were a little too small lay just past depth 44.
    # Two of the rhomb rules make about 14 tiles of each one, Danzer's eight, and
    # Taylor-Socolar four of each of its 2,048, so one depth is plenty. A depth of the square-triangle tiling is
    # one more ring of neighbors.
    larger_depths: ClassVar[dict[str, int]] = {
        "socolar-hexagonal": 60,
        "goodman-strauss-7-fold": 3,
        "harriss-9-fold": 3,
        "taylor-socolar": 6,
        "dodecagonal-square-triangle": 50,
        "danzer-7-fold": 3,
    }
    # Where a larger patch lies elsewhere, how to lay it over a smaller one.
    laid_over: ClassVar[dict[str, Callable[[int, int], AperiodicPatch]]] = {
        "penrose-p1": aperiodic_penrose_p1.build_penrose_p1_patch,
        "danzer-7-fold": aperiodic_danzer_7_fold.build_danzer_7_fold_patch,
        "ammann-a3": aperiodic_ammann_a3.build_ammann_a3_patch,
    }
    # Where a cell of the usual board is not named the same on the smallest.
    renamed: ClassVar[dict[str, Any]] = {
        "penrose-p1": aperiodic_penrose_p1,
        "ammann-a3": aperiodic_ammann_a3,
    }
    # Where corners always count, the tiling with the same cells in which they do not.
    sharing_edges: ClassVar[dict[str, str]] = {"penrose-p3-rhombs-vertex": "penrose-p3-rhombs"}
    # Where corners lie on the sides of other tiles, so a side can have several neighbors.
    partly_shared_sides = ("ammann-a2", "ammann-a3", "ammann-a4")

    def _complete(
        self, geometry: str, outlines: Sequence[Sequence[tuple[float, float]]]
    ) -> list[bool]:
        """Whether each cell has every neighbor that it has in the whole tiling."""
        if geometry in self.partly_shared_sides:
            return _surrounded(outlines)
        # Counting neighbors is not enough: a pentagon in the notch of a star has two sides
        # in common with it.
        ends = [[(round(x, 3), round(y, 3)) for x, y in outline] for outline in outlines]
        sides = [
            [frozenset((corners[at - 1], corner)) for at, corner in enumerate(corners)]
            for corners in ends
        ]
        uses = Counter(side for own in sides for side in own)
        return [all(uses[side] == 2 for side in own) for own in sides]

    def test_tiles_computed_past_the_edge_are_those_of_a_larger_patch(self) -> None:
        requests: list[dict[str, Any]] = []
        patches = []
        for geometry in self.geometries:
            usual = comparison_patch_depth(geometry)
            larger = self.larger_depths.get(geometry, usual + 2)
            if geometry in self.laid_over:
                patch = self.laid_over[geometry](larger, usual)
            else:
                patch = build_aperiodic_patch(self.sharing_edges.get(geometry, geometry), larger)
            for corners in (False, True):
                patches.append(patch)
                requests.append(
                    {
                        "geometry": geometry,
                        "grid_size": 16,
                        "corner_neighbors": corners,
                        "ids": [cell.id for cell in patch.cells],
                    }
                )
        results = self._run_engine(tiles=requests)["tiles"]
        for request, patch, actual in zip(requests, patches, results, strict=True):
            with self.subTest(request["geometry"], corners=request["corner_neighbors"]):
                keys = actual["keys"]
                self.assertNotIn(None, keys)
                self.assertEqual(len(set(keys)), len(patch.cells))
                # The board of today is a part of it, and most of the patch is not on the board.
                board = build_topology_preview(
                    {"geometry": request["geometry"], "grid_size": request["grid_size"]}
                )
                self.assertEqual(actual["on_board"], len(board["cells"]))
                self.assertGreater(len(patch.cells), 3 * len(board["cells"]))
                # A tile's own name leads back to it.
                self._assert_same(actual["named"], keys)
                if request["geometry"] in WINDOW_TILINGS:
                    self.assertEqual(actual["names"], request["ids"])
                elif LINE_GRID_TILINGS.get(request["geometry"], {}).get("ids_count_lines"):
                    # It is Python's own, but for a tile on the line between two sectors.
                    for cell, name in zip(patch.cells, actual["names"], strict=True):
                        sectors = (math.atan2(*reversed(cell.center)) / math.pi * 5 - 1) / 2
                        if abs(sectors - round(sectors)) < 1e-5:
                            name = ":".join([name[:2], cell.id[3], name[5:]])
                        self.assertEqual(name, cell.id)
                elif request["geometry"] in SPLIT_TILINGS:
                    # It is Python's own, but for the sign that rounding leaves on a zero.
                    self.assertEqual(
                        *(
                            [f"{name}:".replace(":-0.0:", ":0.0:") for name in names]
                            for names in (actual["names"], request["ids"])
                        )
                    )
                self._assert_same(actual["kinds"], [cell.kind for cell in patch.cells])
                farthest = max(
                    min(math.dist(corner, other) for other in outline)
                    for cell, outline in zip(patch.cells, actual["outlines"], strict=True)
                    for corner in cell.vertices
                )
                self.assertLess(farthest, 2e-6)
                key_by_id = dict(zip(request["ids"], keys, strict=True))
                sharing = [{key_by_id[other] for other in cell.neighbors} for cell in patch.cells]
                expected = sharing
                if request["corner_neighbors"] or request["geometry"] in self.sharing_edges:
                    preview = {
                        "cells": [
                            {"vertices": [{"x": x, "y": y} for x, y in cell.vertices]}
                            for cell in patch.cells
                        ]
                    }
                    expected = [{keys[at] for at in row} for row in _touching_cells(preview)]
                # The patch ends somewhere, so only what is well inside has every neighbor.
                complete = set(
                    compress(
                        keys,
                        self._complete(
                            request["geometry"], [cell.vertices for cell in patch.cells]
                        ),
                    )
                )
                inside = 0
                wrong = 0
                for key, around, touching, found in zip(
                    keys, sharing, expected, actual["neighbors"], strict=True
                ):
                    if {key, *around, *touching} <= complete:
                        inside += 1
                        wrong += sorted(touching) != sorted(found)
                    elif not touching <= set(found):
                        wrong += 1
                self.assertEqual(wrong, 0)
                self.assertGreater(inside, 0.75 * len(patch.cells))

    def test_boards_of_every_depth_go_on_where_they_lie(self) -> None:
        self.assertEqual(self.laid_over.keys(), SPLIT_STARTS.keys())
        requests: list[dict[str, Any]] = []
        expected = []
        for geometry, lay_over in self.laid_over.items():
            if geometry not in self.geometries:
                continue
            width, height, _ = board_size_for(geometry, 16)
            for depth in patch_depths(geometry):
                board = {cell.id for cell in build_aperiodic_patch(geometry, depth).cells}
                larger = lay_over(depth + 1, depth).cells
                # The whole board, and a fifth of what lies past it, on every side.
                cells = [cell for cell in larger if cell.id in board]
                self.assertEqual(len(cells), len(board))
                cells += [cell for cell in larger if cell.id not in board][::5]
                expected.append(cells)
                size = {"width": width, "height": height, "patch_depth": depth}
                requests.append({"geometry": geometry, "ids": [cell.id for cell in cells], **size})
        for request, cells, actual in zip(
            requests, expected, self._run_engine(tiles=requests)["tiles"], strict=True
        ):
            geometry, depth = request["geometry"], request["patch_depth"]
            with self.subTest(geometry, depth=depth):
                self.assertEqual(actual["on_board"], patch_cell_counts(geometry)[depth])
                self.assertEqual(actual["names"], request["ids"])
                self.assertEqual(actual["kinds"], [cell.kind for cell in cells])
                farthest = max(
                    math.dist(corner, other)
                    for cell, outline in zip(cells, actual["outlines"], strict=True)
                    for corner, other in zip(cell.vertices, outline, strict=True)
                )
                self.assertLess(farthest, 2e-6)

    def test_a_drawing_on_a_tiling_that_never_repeats_runs_past_the_edge(self) -> None:
        # As above, with the browser's board far smaller than the one Python runs on.
        rules = {
            rule: "32101" if rule == "wireworld" else "110111"
            for rule, geometries in self.rules.items()
            if geometries == list(FEATURED_GEOMETRIES) and rule != "whirlpool"
        } | {"penrose-greenberg-hastings": "1"}
        planes: list[dict[str, Any]] = []
        expected: list[list[dict[str, int]]] = []
        for geometry in self.geometries:
            preview, sharing = (
                build_topology_preview({"geometry": shown, "grid_size": 16})
                for shown in (geometry, self.sharing_edges.get(geometry, geometry))
            )
            complete = self._complete(
                geometry,
                [
                    [(vertex["x"], vertex["y"]) for vertex in cell["vertices"]]
                    for cell in sharing["cells"]
                ],
            )
            inside = {
                cell["id"]
                for at, (cell, row) in enumerate(
                    zip(preview["cells"], preview["neighbors"], strict=True)
                )
                if complete[at]
                # Every tile around a corner is there when each has all its own.
                and (geometry not in self.sharing_edges or all(complete[near] for near in row))
            }
            # The browser's board is the smallest, which may lie elsewhere.
            names = (
                _names_on_smaller(self.renamed[geometry], comparison_patch_depth(geometry), 0)
                if geometry in self.renamed
                else {}
            )
            for rule, seed in rules.items():
                result = run_filmstrip_request(
                    _filmstrip(rule, seed=seed, geometries=[geometry], grid_size=16, frames=16)
                )
                frames: list[dict[str, int]] = []
                for frame in result["tilings"][0]["frames"]:
                    if not frame.keys() <= inside:
                        break
                    frames.append({names.get(cell, cell): state for cell, state in frame.items()})
                self.assertGreaterEqual(len(frames), 3, f"{rule} on {geometry}")
                planes.append(
                    {
                        "rule": rule,
                        "geometry": geometry,
                        "width": 16,
                        "height": 16,
                        "patch_depth": 0,
                        "cells": frames[0],
                        "generations": len(frames),
                    }
                )
                expected.append(frames)
        actual = self._run_engine(planes=planes)["planes"]
        # Names hold rounded centers, whose last digit may differ, but tiles have numbers.
        numbered = iter(
            self._run_engine(
                tiles=[
                    {**request, "ids": [cell for frame in frames for cell in frame]}
                    for runs in (expected, actual)
                    for request, frames in zip(planes, runs, strict=True)
                ]
            )["tiles"]
        )
        by_number = [
            [
                [
                    dict(zip(islice(keys, len(frame)), frame.values(), strict=True))
                    for frame in frames
                ]
                for frames in runs
                for keys in (iter(next(numbered)["keys"]),)
            ]
            for runs in (expected, actual)
        ]
        reached = dict.fromkeys(self.geometries, 0)
        for request, wanted, found in zip(planes, *by_number, strict=True):
            with self.subTest(request["rule"], geometry=request["geometry"]):
                self.assertFalse(any(None in frame for frame in wanted))
                self._assert_same(wanted, found)
            reached[request["geometry"]] = max(reached[request["geometry"]], len(wanted[-1]))
        # A wave went well past the smallest board, which has about 60 tiles.
        self.assertGreater(min(reached.values()), 60)


if __name__ == "__main__":
    unittest.main()
