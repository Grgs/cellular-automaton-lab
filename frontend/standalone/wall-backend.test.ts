import { afterEach, describe, expect, it, vi } from "vitest";

import type { SimulationBackend } from "../types/controller.js";
import type { FilmstripRequest } from "../types/domain.js";
import { createWallBackend } from "./wall-backend.js";
import type { WallBoard, WallIndex } from "./wall-engine.js";

const INDEX: WallIndex = {
    version: 1,
    grid_size: 3,
    geometries: ["square"],
    rules: [],
};

/** Three cells in a row, so a blinker-like rule has something to do. */
const BOARD: WallBoard = {
    version: 1,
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
        height: 1,
        patch_depth: 0,
    },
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

const PYTHON_FILMSTRIP = { from: "python" };

function pythonBackend() {
    return {
        getRules: vi.fn(async () => ({ rules: [{ name: "from-python" }] })),
        requestFilmstrip: vi.fn(async () => PYTHON_FILMSTRIP),
        previewTopology: vi.fn(async () => PYTHON_FILMSTRIP),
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
            height: 1,
            patch_depth: 0,
        });
        expect(preview.cells.map((cell) => cell.id)).toEqual(["a", "b", "c"]);
        expect(preview.cells[1]?.center).toEqual({ x: 1.5, y: 0.5 });

        expect(python.requestFilmstrip).not.toHaveBeenCalled();
        expect(python.previewTopology).not.toHaveBeenCalled();
        // The index and the board, each downloaded once.
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("hands other requests to Python with their options", async () => {
        serve({ "index.json": INDEX, "square.json": BOARD });
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");
        const request = { ...REQUEST, geometries: ["square", "hex"] };
        const options = { signal: new AbortController().signal };

        expect(await backend.requestFilmstrip(request, options)).toBe(PYTHON_FILMSTRIP);
        expect(python.requestFilmstrip).toHaveBeenCalledWith(request, options);
    });

    it.each([
        ["is missing", {}],
        ["has another version", { "index.json": { ...INDEX, version: 2 }, "square.json": BOARD }],
    ])("uses Python when the export %s", async (_case, files) => {
        serve(files);
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");

        expect((await backend.getRules()).rules[0]?.name).toBe("from-python");
        expect(await backend.requestFilmstrip(REQUEST)).toBe(PYTHON_FILMSTRIP);
    });

    it("retries a board that failed to download", async () => {
        const files: Record<string, unknown> = { "index.json": INDEX };
        serve(files);
        const python = pythonBackend();
        const backend = createWallBackend(python, "https://wall.test/");

        expect(await backend.requestFilmstrip(REQUEST)).toBe(PYTHON_FILMSTRIP);
        files["square.json"] = BOARD;
        expect((await backend.requestFilmstrip(REQUEST)).tilings).toHaveLength(1);
    });
});
