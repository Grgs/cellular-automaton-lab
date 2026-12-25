import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    fakeBackend,
    paintCell,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type {
    FilmstripRequest,
    PatternPayload,
    SeedFilmstripResult,
    TopologyPreview,
    TopologyPreviewRequest,
    TopologySpec,
} from "../types/domain.js";
import type { OpenedPattern } from "./compare-opened-pattern.js";

const SIDE = 8;

function spec(tiling_family: string, width = SIDE, height = width): TopologySpec {
    return {
        tiling_family,
        adjacency_mode: "edge",
        sizing_mode: "grid",
        width,
        height,
        patch_depth: 0,
    };
}

/** Every tiling is a plain square grid, ordered row by row. */
function gridPreview(request: TopologyPreviewRequest): TopologyPreview {
    const width = request.width ?? SIDE;
    const height = request.height ?? width;
    const places = Array.from({ length: width * height }, (_, index) => ({
        x: index % width,
        y: Math.floor(index / width),
    }));
    return {
        topology_revision: "t",
        topology_spec: spec(request.geometry, width, height),
        center: { x: width / 2, y: height / 2 },
        cells: places.map(({ x, y }) => ({
            id: `c:${x}:${y}`,
            kind: "cell",
            center: { x: x + 0.5, y: y + 0.5 },
            vertices: [
                { x, y },
                { x: x + 1, y },
                { x: x + 1, y: y + 1 },
                { x, y: y + 1 },
            ],
        })),
        neighbors: places.map(({ x, y }) =>
            places.flatMap((other, index) =>
                Math.max(Math.abs(other.x - x), Math.abs(other.y - y)) === 1 ? [index] : [],
            ),
        ),
        ...(request.traversal ? { order: places.map(({ x, y }) => `c:${x}:${y}`) } : {}),
    };
}

function gridFilmstrip(request: FilmstripRequest): SeedFilmstripResult {
    return {
        rule_name: request.rule ?? "conway",
        seed: request.seed,
        traversal: "bfs",
        frame_count: 1,
        grid_size: request.grid_size ?? SIDE,
        ...(request.corner_neighbors ? { corner_neighbors: true } : {}),
        tilings: request.geometries.map((geometry) => {
            const { width, height } = request.board_sizes?.[geometry] ?? {
                width: SIDE,
                height: SIDE,
            };
            const order = Array.from(
                { length: width * height },
                (_, index) => `c:${index % width}:${Math.floor(index / width)}`,
            );
            return {
                geometry,
                tiling_family: geometry,
                family: "regular",
                cell_count: order.length,
                topology_spec: spec(geometry, width, height),
                frames: [
                    Object.fromEntries(
                        [...request.seed.replace(/\D/g, "")].flatMap((digit, index) =>
                            digit === "0" ? [] : [[order[index] ?? "", Number(digit)]],
                        ),
                    ),
                ],
                extinction_step: null,
                period: null,
                note: null,
                seed_order: order,
            };
        }),
    };
}

function pattern(overrides: Partial<OpenedPattern> = {}): OpenedPattern {
    return {
        rule: "conway",
        topologySpec: spec("Square", 10, 6),
        cellsById: { "c:1:0": 1, "c:2:0": 1, "c:3:0": 1 },
        ...overrides,
    };
}

async function mountLab() {
    const { mountComparePanel } = await import("./compare-panel.js");
    const requestFilmstrip = vi.fn(async (request: FilmstripRequest) => gridFilmstrip(request));
    const previewTopology = vi.fn(async (request: TopologyPreviewRequest) => gridPreview(request));
    const onRouteChange = vi.fn();
    const handle = mountComparePanel({
        openOnMount: true,
        backend: {
            ...fakeBackend().backend,
            requestFilmstrip,
            previewTopology,
        },
        bootstrapData: bootstrapData(),
        onRouteChange,
    });
    const runWall = (geometries: string[], rule = "conway"): Promise<void> =>
        handle.runDefaultFilmstrip({
            seed: "111",
            rule,
            traversal: "bfs",
            grid_size: SIDE,
            geometries,
        });
    return { handle, requestFilmstrip, previewTopology, onRouteChange, runWall };
}

const isEnlarged = (): boolean => document.querySelector(".compare-filmstrip--speaker") !== null;
const boardNames = (): (string | null)[] =>
    [...document.querySelectorAll(".compare-filmstrip-label")].map((label) => label.textContent);
const status = (): string => document.querySelector(".compare-status")?.textContent ?? "";
const press = (key: string, init: KeyboardEventInit = {}): boolean =>
    document.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
    );
const pressedTools = (): (string | null)[] =>
    [...document.querySelectorAll('.compare-paint-tool[aria-pressed="true"]')].map((button) =>
        button.getAttribute("aria-label"),
    );

describe("the Lab on the wall", () => {
    useComparePanelEnvironment();

    it("opens a pattern alone and enlarged, at its own size, and undoes to the wall before", async () => {
        const { handle, requestFilmstrip, onRouteChange, runWall } = await mountLab();
        await runWall(["square", "hex"]);

        expect(await handle.openSharedPattern(pattern())).toBeNull();
        expect(boardNames()).toEqual(["Square"]);
        expect(isEnlarged()).toBe(true);
        expect(window.location.hash).toBe("#/lab&focus=square");
        expect(onRouteChange).toHaveBeenCalled();
        expect(requestFilmstrip.mock.calls.at(-1)?.[0]).toMatchObject({
            seed: "0111",
            geometries: ["square"],
            board_sizes: { square: { width: 10, height: 6 } },
        });
        expect(status()).toContain("Opened a pattern on Square");

        document.querySelector<HTMLButtonElement>(".compare-history-action")?.click();
        await vi.waitFor(() => expect(boardNames()).toEqual(["Square", "Hex"]));
        await vi.waitFor(() => expect(isEnlarged()).toBe(false));
        expect(window.location.hash).toBe("");
        handle.dispose();
    });

    it("draws a pattern on the board that already fits it, keeping the others", async () => {
        const { handle, requestFilmstrip, runWall } = await mountLab();
        await runWall(["hex", "square"]);

        const opened = pattern({ topologySpec: spec("Square"), cellsById: { "c:4:4": 1 } });
        expect(await handle.openSharedPattern(opened)).toBeNull();
        expect(requestFilmstrip).toHaveBeenCalledOnce();
        expect(boardNames()).toEqual(["Hex", "Square"]);
        expect(window.location.hash).toBe("#/lab&focus=square");
        expect(document.querySelector(".is-hero.is-painted")).not.toBeNull();
        handle.dispose();
    });

    it("says why a pattern cannot be shown, and leaves the wall alone", async () => {
        const { handle, requestFilmstrip, runWall } = await mountLab();
        await runWall(["hex", "square"]);

        const problems = [
            await handle.openSharedPattern(pattern({ rule: "brians-brain" })),
            await handle.openSharedPattern(pattern({ topologySpec: spec("Nowhere") })),
            await handle.openSharedPattern(pattern({ rule: "kagome-life" })),
        ];
        expect(problems).toEqual([
            'The wall cannot run this pattern\'s rule, "brians-brain".',
            'There is no "Nowhere" tiling to show this pattern on.',
            "Kagome Life does not run on Square.",
        ]);
        expect(status()).toBe("Error: Kagome Life does not run on Square.");
        expect(requestFilmstrip).toHaveBeenCalledOnce();
        expect(boardNames()).toEqual(["Hex", "Square"]);
        expect(isEnlarged()).toBe(false);
        handle.dispose();
    });

    it("enlarges the inspected or first board for a bare Lab address, in place", async () => {
        const { handle, runWall } = await mountLab();
        window.history.replaceState(null, "", "#/lab");
        await runWall(["hex", "square"]);
        expect(window.location.hash).toBe("#/lab&focus=hex");
        expect(document.querySelector(".is-hero .compare-filmstrip-label")?.textContent).toBe(
            "Hex",
        );

        press("Escape");
        expect(window.location.hash).toBe("");
        expect(isEnlarged()).toBe(false);
        handle.dispose();
    });

    it("opens a board for a Lab address that names one the wall does not have", async () => {
        const { handle, runWall } = await mountLab();
        window.history.replaceState(null, "", "#/lab&focus=gone");
        await runWall(["hex", "square"]);
        expect(window.location.hash).toBe("#/lab&focus=hex");
        expect(isEnlarged()).toBe(true);
        handle.dispose();
    });

    it("offers a tiling's own rules while it is enlarged, and drops the other boards for one", async () => {
        const { handle, runWall } = await mountLab();
        await runWall(["square", "kagome"]);
        const ruleSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison rule"]',
        )!;
        const rules = (): string[] => [...ruleSelect.options].map(({ value }) => value);
        expect(rules()).not.toContain("kagome-life");

        document.querySelectorAll<HTMLElement>(".compare-filmstrip-board-chrome")[1]?.click();
        expect(rules()).toContain("kagome-life");
        ruleSelect.value = "kagome-life";
        ruleSelect.dispatchEvent(new Event("change", { bubbles: true }));
        await vi.waitFor(() => expect(boardNames()).toEqual(["Kagome"]));
        await vi.waitFor(() => expect(status()).toContain("does not run on 1 of the tilings"));

        press("z", { ctrlKey: true });
        await vi.waitFor(() => expect(boardNames()).toEqual(["Square", "Kagome"]));
        await vi.waitFor(() => expect(ruleSelect.value).toBe("conway"));
        handle.dispose();
    });

    it("brings wires with WireWorld, and the earlier seed back after it", async () => {
        const { handle, runWall } = await mountLab();
        await runWall(["square", "hex"]);
        const seedSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison seed"]',
        )!;
        const seeds = () => [...seedSelect.options].map(({ value }) => value);
        const earlier = seedSelect.value;
        expect(seeds()).not.toContain("wire");
        const ruleSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison rule"]',
        )!;

        ruleSelect.value = "wireworld";
        ruleSelect.dispatchEvent(new Event("change", { bubbles: true }));
        // It runs on every tiling, so the other boards stay.
        await vi.waitFor(() => expect(status()).toContain("Filmstrip ready"));
        expect(boardNames()).toHaveLength(2);
        expect(seedSelect.value).toBe("wire");

        ruleSelect.value = "conway";
        ruleSelect.dispatchEvent(new Event("change", { bubbles: true }));
        expect(seedSelect.value).toBe(earlier);
        expect(seeds()).not.toContain("wire");
        handle.dispose();
    });

    it("keeps a drawing when the rule changes", async () => {
        const { handle, requestFilmstrip, runWall } = await mountLab();
        await runWall(["square", "hex"]);
        paintCell("c:4:4");
        const ruleSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison rule"]',
        )!;
        ruleSelect.value = "highlife";
        ruleSelect.dispatchEvent(new Event("change", { bubbles: true }));
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        await vi.waitFor(() => expect(status()).toContain("Filmstrip ready"));

        const painted = document.querySelectorAll(".compare-filmstrip-board.is-painted");
        expect(painted).toHaveLength(1);
        expect(painted[0]?.querySelector(".compare-filmstrip-count")?.textContent).toBe("4 live");
        handle.dispose();
    });

    it("counts corner neighbors on every board, keeping drawings", async () => {
        const { handle, requestFilmstrip, previewTopology, runWall } = await mountLab();
        await runWall(["square", "hex"]);
        paintCell("c:4:4");
        previewTopology.mockClear();
        const neighborSelect = document
            .querySelector('option[value="corners"]')
            ?.closest("select") as HTMLSelectElement;
        neighborSelect.value = "corners";
        neighborSelect.dispatchEvent(new Event("change", { bubbles: true }));
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        await vi.waitFor(() => expect(status()).toContain("Filmstrip ready"));

        expect(requestFilmstrip.mock.calls.at(-1)?.[0].corner_neighbors).toBe(true);
        for (const geometry of ["square", "hex"]) {
            expect(previewTopology).toHaveBeenCalledWith({
                geometry,
                width: SIDE,
                height: SIDE,
                patch_depth: 0,
                corner_neighbors: true,
            });
        }
        expect(document.querySelectorAll(".compare-filmstrip-board.is-painted")).toHaveLength(1);
        expect(document.querySelector(".compare-caption")?.textContent).toContain(
            "counting corners",
        );
        handle.dispose();
    });

    it("opens a pattern with the neighbors it was made with", async () => {
        const { handle, requestFilmstrip, runWall } = await mountLab();
        await runWall(["hex", "square"]);
        const opened = pattern({ topologySpec: spec("Square"), cornerNeighbors: true });

        // The board on the wall is the same size, but counts its neighbors another way.
        expect(await handle.openSharedPattern(opened)).toBeNull();
        expect(boardNames()).toEqual(["Square"]);
        expect(requestFilmstrip.mock.calls.at(-1)?.[0].corner_neighbors).toBe(true);

        const { cornerNeighbors: _, ...older } = opened;
        expect(await handle.openSharedPattern(older)).toBeNull();
        expect(requestFilmstrip.mock.calls.at(-1)?.[0]).not.toHaveProperty("corner_neighbors");
        handle.dispose();
    });

    it("picks tools from the keyboard only while a board is enlarged", async () => {
        const { handle, runWall } = await mountLab();
        await runWall(["square", "hex"]);
        press("l");
        expect(pressedTools()).toEqual([]);

        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        press("l");
        press("2");
        expect(pressedTools()).toEqual(["Draw a line", "Brush size 2"]);
        // A pressed button keeps the focus, and letters still reach the tools.
        document
            .querySelector('[aria-label="Draw a line"]')
            ?.dispatchEvent(new KeyboardEvent("keydown", { key: "f", bubbles: true }));
        expect(pressedTools()).toContain("Fill an area");
        // Typing in a field is not a shortcut.
        document
            .querySelector('input.compare-field[type="text"]')
            ?.dispatchEvent(new KeyboardEvent("keydown", { key: "e", bubbles: true }));
        expect(pressedTools()).toContain("Fill an area");
        handle.dispose();
    });

    it("copies a board's link and opens a copied pattern", async () => {
        const { handle, runWall } = await mountLab();
        await runWall(["square", "hex"]);
        const copied: string[] = [];
        const copiedPattern: PatternPayload = {
            format: "cellular-automaton-lab-pattern",
            version: 5,
            topology_spec: { ...spec("square", 10, 6) },
            rule: "conway",
            cells_by_id: { "c:1:1": 1 },
        };
        vi.stubGlobal("navigator", {
            clipboard: {
                writeText: async (text: string) => void copied.push(text),
                readText: async () => JSON.stringify(copiedPattern),
            },
        });
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        handle.executeMenuCommand({ type: "board", action: "share" });
        await vi.waitFor(() => expect(copied).toHaveLength(1));
        expect(copied[0]).toMatch(/^[^#]*#share=v1\.[\w-]+$/);

        handle.executeMenuCommand({ type: "board", action: "paste" });
        // The catalog here has no tiling of this name, which shows the pattern was read.
        await vi.waitFor(() => expect(status()).toContain('no "square" tiling'));
        vi.unstubAllGlobals();
        handle.dispose();
    });
});
