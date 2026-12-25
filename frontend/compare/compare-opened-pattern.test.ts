import { describe, expect, it, vi } from "vitest";

import type { TopologyPreview, TopologyPreviewRequest, TopologySpec } from "../types/domain.js";
import { fitOpenedPattern, OpenPatternError } from "./compare-opened-pattern.js";

const PER_UNIT = 2;

/** A grid tiling with two cells per unit, ordered from the first unit on. */
function fakeBackend() {
    return {
        previewTopology: vi.fn(async (request: TopologyPreviewRequest) => {
            const width = request.width ?? 3;
            const height = request.height ?? 3;
            const ids = Array.from({ length: width * height }, (_, index) =>
                ["a", "b"].map((kind) => `${kind}:${index % width}:${Math.floor(index / width)}`),
            ).flat();
            return {
                topology_spec: { width, height },
                cells: ids.map((id) => ({ id, kind: "cell" })),
                neighbors: ids.map(() => []),
                repeats: {
                    places: ids.map((id) => {
                        const [kind, x, y] = id.split(":");
                        return [kind === "a" ? 0 : 1, Number(x), Number(y)];
                    }),
                    unit: [1, 1],
                    tiles: 2,
                    shifted: false,
                    skew: 0,
                    checkerboard: false,
                },
                ...(request.traversal ? { order: ids } : {}),
            } as unknown as TopologyPreview;
        }),
    };
}

function spec(width: number, height: number, overrides: Partial<TopologySpec> = {}): TopologySpec {
    return {
        tiling_family: "pairs",
        adjacency_mode: "edge",
        sizing_mode: "grid",
        width,
        height,
        patch_depth: 0,
        ...overrides,
    };
}

function fit(
    topologySpec: TopologySpec,
    cellsById: Record<string, number>,
    flags: { kaleidoscope?: true; endless?: true } = {},
) {
    return fitOpenedPattern(
        fakeBackend(),
        "pairs",
        { rule: "conway", topologySpec, cellsById, ...flags },
        [0, 1, 2],
    );
}

describe("fitting an opened pattern", () => {
    it("keeps the board's size and turns its cells into a seed", async () => {
        const fitted = await fit(spec(5, 4), { "b:0:0": 1, "a:1:0": 2 });
        expect(fitted).toEqual({
            size: { width: 5, height: 4 },
            cells: { "b:0:0": 1, "a:1:0": 2 },
            run: "board",
            seed: "012",
            isCropped: false,
            missing: 0,
        });
    });

    it("opens an empty board", async () => {
        expect((await fit(spec(5, 4), {})).seed).toBe("0");
    });

    it("reads a state the rule lacks as live, and counts cells the tiling lacks", async () => {
        const fitted = await fit(spec(5, 4), { "a:0:0": 7, "z:0:0": 1 });
        expect(fitted.cells).toEqual({ "a:0:0": 1 });
        expect(fitted.missing).toBe(1);
        await expect(fit(spec(5, 4), { "z:0:0": 1 })).rejects.toThrow(OpenPatternError);
    });

    it("crops a board too large to show around its pattern, an even distance over", async () => {
        const cells = { "a:150:90": 1, "b:152:91": 1 };
        const { size, cells: moved, isCropped } = await fit(spec(200, 120), cells);
        expect(isCropped).toBe(true);
        expect(size.width * size.height * PER_UNIT).toBeLessThanOrEqual(10000);
        const [[first, second], [x, y]] = [
            Object.keys(moved).map((id) => id.split(":").slice(1).map(Number)),
            [150, 90],
        ] as [number[][], number[]];
        const dx = x! - first![0]!;
        const dy = y! - first![1]!;
        expect([dx % 2, dy % 2]).toEqual([0, 0]);
        expect(second).toEqual([152 - dx, 91 - dy]);
    });

    it.each([
        ["first", { "a:0:0": 1 }],
        ["last", { "a:199:119": 1 }],
        ["a whole row", { "a:0:5": 1, "a:199:5": 1 }],
    ])("keeps the %s cells of a cropped board", async (_, cells) => {
        const fitted = await fit(spec(200, 120), cells);
        expect(fitted.isCropped).toBe(true);
        expect(fitted.missing).toBe(0);
    });

    it("keeps cells off the board where the pattern has no edge, and nowhere else", async () => {
        const cells = { "a:1:1": 1, "b:-40:7": 1, "z:0:0": 1 };
        const endless = await fit(spec(5, 4), cells, { endless: true });
        expect(endless).toMatchObject({ run: "endless", missing: 1, isCropped: false });
        expect(endless.cells).toEqual({ "a:1:1": 1, "b:-40:7": 1 });
        const onBoard = await fit(spec(5, 4), cells);
        expect(onBoard).toMatchObject({ run: "board", missing: 2, cells: { "a:1:1": 1 } });
    });

    it("moves no cells of a pattern without an edge whose board is too large", async () => {
        const cells = { "a:150:100": 1, "b:900:-7": 1 };
        const fitted = await fit(spec(200, 120), cells, { endless: true });
        expect(fitted.cells).toEqual(cells);
        expect(fitted.size.width * fitted.size.height).toBeLessThanOrEqual(5000);
    });

    it("says so when the pattern itself is too large", async () => {
        const cells = { "a:0:0": 1, "a:199:119": 1 };
        await expect(fit(spec(200, 120), cells)).rejects.toThrow("more than 10000 cells");
    });

    it("asks for a patch at its own depth", async () => {
        const fitted = await fit(spec(8, 8, { sizing_mode: "patch_depth", patch_depth: 4 }), {});
        expect(fitted.size).toEqual({ width: 8, height: 8, patch_depth: 4 });
    });
});
