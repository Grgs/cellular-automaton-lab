import { afterEach, describe, expect, it, vi } from "vitest";

import type { SimulationBackend } from "../types/controller.js";
import type { CompareRequest, FilmstripRequest } from "../types/domain.js";
import { createWallBackend } from "./wall-backend.js";
import type { WallBoard, WallIndex } from "./wall-engine.js";

const INDEX: WallIndex = {
    version: 4,
    grid_sizes: [2, 64],
    geometries: ["square", "hex"],
    rules: [],
    pattern_sizes: { single: 1 },
};

/** Three cells in a row, so a blinker-like rule has something to do. */
const BOARD: WallBoard = {
    version: 4,
    geometry: "square",
    tiling_family: "square",
    family: "regular",
    label: "Square",
    topology_revision: "rev",
    topology_spec: {
        tiling_family: "square",
        adjacency_mode: "edge",
        sizing_mode: "grid",
        width: 3,
        height: 3,
        patch_depth: 0,
    },
    dimensions: [3, 64],
    kinds: ["cell"],
    cells: [
        ["a", 0, 0.5, 0.5, 0, 0, 1, 0, 1, 1],
        ["b", 0, 1.5, 0.5, 1, 0, 2, 0, 2, 1],
        ["c", 0, 2.5, 0.5, 2, 0, 3, 0, 3, 1],
    ],
    neighbors: [[1], [0, 2], [1]],
    orders: { bfs: [1, 0, 2] },
    shapes: { single: [1] },
};

const REQUEST: FilmstripRequest = {
    seed: "",
    rule: "penrose-greenberg-hastings",
    traversal: "bfs",
    frames: 3,
    grid_size: 3,
    geometries: ["square"],
    pattern: "single",
};

const ANALYSIS: CompareRequest = {
    seed: "",
    rule: "penrose-greenberg-hastings",
    traversal: "bfs",
    steps: 20,
    grid_size: 3,
    geometries: ["square"],
    pattern: "single",
};

const PYTHON_FILMSTRIP = { from: "python" };

function pythonBackend() {
    return {
        getRules: vi.fn(async () => ({ rules: [{ name: "from-python" }] })),
        requestFilmstrip: vi.fn(async () => PYTHON_FILMSTRIP),
        previewTopology: vi.fn(async () => PYTHON_FILMSTRIP),
        compareSeed: vi.fn(async () => PYTHON_FILMSTRIP),
    } as unknown as SimulationBackend;
}

function serve(files: Record<string, unknown>) {
    const fetchMock = vi.fn(async (url: string) => {
        const body = files[url.replace("https://wall.test/", "")];
        return body === undefined ? new Response(null, { status: 404 }) : Response.json(body);
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("wall backend", () => {
    it("answers exported boards without calling Python", async () => {
        const fetchMock = serve({ "index.json": INDEX, "square.json": BOARD });
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");

        expect(await backend.getRules()).toEqual({ rules: [] });
        const filmstrip = await backend.requestFilmstrip(REQUEST);
        expect(filmstrip.tilings[0]?.frames).toEqual([
            { b: 1 },
            { a: 1, b: 2, c: 1 },
            { a: 2, b: 3, c: 2 },
        ]);
        const preview = await backend.previewTopology({
            geometry: "square",
            width: 3,
            height: 3,
            patch_depth: 0,
        });
        expect(preview.cells.map((cell) => cell.id)).toEqual(["a", "b", "c"]);
        expect(preview.cells[1]?.center).toEqual({ x: 1.5, y: 0.5 });

        expect(python.requestFilmstrip).not.toHaveBeenCalled();
        expect(python.previewTopology).not.toHaveBeenCalled();
        // The index and the board, each downloaded once.
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("analyzes exported boards without calling Python", async () => {
        serve({ "index.json": INDEX, "square.json": BOARD });
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");

        const analysis = await backend.compareSeed(ANALYSIS);
        // The wave leaves the middle, crosses the ends, and the row rests again.
        expect(analysis.results[0]).toMatchObject({
            population: [1, 3, 3, 2, 0, 0],
            classification: "extinct",
            extinction_step: 4,
            steps_run: 5,
            period: 1,
            seed_bits: 1,
        });
        expect(analysis.degenerate).toBe(true);
        expect(python.compareSeed).not.toHaveBeenCalled();

        const options = { signal: new AbortController().signal };
        const whirlpool = { ...ANALYSIS, rule: "whirlpool" };
        expect(await backend.compareSeed(whirlpool, options)).toBe(PYTHON_FILMSTRIP);
        expect(python.compareSeed).toHaveBeenCalledWith(whirlpool, options);
    });

    it("stops an analysis that was cancelled", async () => {
        serve({ "index.json": INDEX, "square.json": BOARD });
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");

        await expect(
            backend.compareSeed(ANALYSIS, { signal: AbortSignal.abort() }),
        ).rejects.toThrow();
        expect(python.compareSeed).not.toHaveBeenCalled();
    });

    it("hands other requests to Python with their options", async () => {
        serve({ "index.json": INDEX, "square.json": BOARD });
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");
        const request = { ...REQUEST, geometries: ["square", "triangle"] };
        const options = { signal: new AbortController().signal };

        expect(await backend.requestFilmstrip(request, options)).toBe(PYTHON_FILMSTRIP);
        expect(python.requestFilmstrip).toHaveBeenCalledWith(request, options);
    });

    it.each([
        ["is missing", {}],
        ["has another version", { "index.json": { ...INDEX, version: 1 }, "square.json": BOARD }],
    ])("uses Python when the export %s", async (_case, files) => {
        serve(files);
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");

        expect((await backend.getRules()).rules[0]?.name).toBe("from-python");
        expect(await backend.requestFilmstrip(REQUEST)).toBe(PYTHON_FILMSTRIP);
    });

    it("lays out a repeating tiling at the requested size", async () => {
        const unit = {
            version: 4,
            geometry: "hex",
            tiling_family: "hex",
            family: "regular",
            label: "Hex",
            topology_spec: BOARD.topology_spec,
            dimensions: [3, 5],
            topology_revisions: ["three", "four", "five"],
            unit: [1, 1],
            odd_row_shift: 0.5,
            row_skew: null,
            checkerboard: false,
            faces: [
                {
                    id: "c:{x}:{y}",
                    kind: "hexagon",
                    center: [0, 0],
                    vertices: [[0, -0.5]],
                    extra: [0, 0],
                    neighbors: [[[0, 1, 0]], [[0, 1, 0]]],
                },
            ],
            patterns: { single: [[0, 0]] },
        };
        const fetchMock = serve({ "index.json": INDEX, "hex.json": unit });
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");
        const sizes: [number, number, string][] = [];
        for (const grid_size of [2, 4, 64]) {
            const preview = await backend.previewTopology({ geometry: "hex", grid_size });
            sizes.push([
                preview.cells.length,
                preview.topology_spec.width,
                preview.topology_revision,
            ]);
        }

        // Sizes outside the tiling's own range are clamped to it.
        expect(sizes).toEqual([
            [9, 3, "three"],
            [16, 4, "four"],
            [25, 5, "five"],
        ]);
        expect(python.previewTopology).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("reads another patch depth from that depth's own file", async () => {
        const spec = { ...BOARD.topology_spec, sizing_mode: "patch_depth", patch_depth: 3 };
        const patch: WallBoard = { ...BOARD, topology_spec: spec, patch_depths: [0, 4] };
        const shallower: WallBoard = {
            ...patch,
            topology_spec: { ...spec, patch_depth: 1 },
            cells: BOARD.cells.slice(0, 2),
            neighbors: [[1], [0]],
            orders: { bfs: [0, 1] },
            shapes: { single: [0] },
        };
        const fetchMock = serve({
            "index.json": INDEX,
            "square.json": patch,
            "square.depth-1.json": shallower,
        });
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");
        const size = { width: 3, height: 3 };

        const usual = await backend.previewTopology({
            geometry: "square",
            ...size,
            patch_depth: 3,
        });
        const other = await backend.previewTopology({
            geometry: "square",
            ...size,
            patch_depth: 1,
        });
        const run = await backend.requestFilmstrip({
            ...REQUEST,
            board_sizes: { square: { ...size, patch_depth: 1 } },
        });

        expect(usual.cells).toHaveLength(3);
        expect(other.cells.map((cell) => cell.id)).toEqual(["a", "b"]);
        expect(other.topology_spec.patch_depth).toBe(1);
        expect(run.tilings[0]?.frames[0]).toEqual({ a: 1 });
        expect(python.previewTopology).not.toHaveBeenCalled();
        expect(python.requestFilmstrip).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledTimes(3);

        // A depth past the export is still Python's.
        await backend.previewTopology({ geometry: "square", ...size, patch_depth: 5 });
        expect(python.previewTopology).toHaveBeenCalledTimes(1);
    });

    it("retries a tiling that failed to download", async () => {
        const files: Record<string, unknown> = { "index.json": INDEX };
        serve(files);
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");

        expect(await backend.requestFilmstrip(REQUEST)).toBe(PYTHON_FILMSTRIP);
        files["square.json"] = BOARD;
        expect((await backend.requestFilmstrip(REQUEST)).tilings).toHaveLength(1);
    });
});
