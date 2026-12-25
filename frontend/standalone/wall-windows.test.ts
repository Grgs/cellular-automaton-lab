import { describe, expect, it } from "vitest";

import socolarWindows from "../test-fixtures/socolar-windows.json";
import type { TileWindow, TopologyPreview } from "../types/domain.js";
import { stepperFor } from "./wall-engine.js";
import { createTiledPlane, planeCells } from "./wall-plane.js";
import { createWindowTiles } from "./wall-windows.js";

const windows = socolarWindows as unknown as TileWindow[];
const anywhere = createWindowTiles({ cells: [], windows })!;
const cells = anywhere.keysIn({ x: -6, y: -6, width: 12, height: 12 }).map((key) => ({
    id: anywhere.idOf(key),
    kind: anywhere.kindOf(key),
    center: anywhere.centerOf(key),
})) as TopologyPreview["cells"];
const tiles = createWindowTiles({ cells, windows })!;
const plane = createTiledPlane({}, tiles);

describe("tiles from windows", () => {
    it("reads the name of any tile, and of nothing else", () => {
        for (const [index, { id }] of cells.entries()) {
            expect(plane.keyOf(id)).toBe(plane.keyOn(index));
        }
        const far = tiles.at(-70_000, 41_000);
        const id = plane.idOf(far);
        expect(id).toMatch(/^sxh:(hx|sq|rh)(:-?\d+){4}$/);
        expect(plane.keyOf(id)).toBe(far);
        expect(plane.indexOf(far)).toBeUndefined();
        const [, code, a, ...others] = id.split(":");
        const rest = others.join(":");
        for (const other of [
            `sxh:${code === "hx" ? "sq" : "hx"}:${a}:${rest}`,
            `sxh:${code}:${Number(a) + 1}:${rest}`,
            `sxh:${code}:${Number(a) + 6}:${rest}`,
            `sxh:${code}:${a}:${rest}:0`,
            `sxh:${code}:${rest}`,
            `other:${a}:${rest}`,
            id.replace(/(\d+)$/, "0$1"),
            "sxh:hx:0:900000000:0:900000000",
            "c:1:2",
            "",
        ]) {
            expect(plane.keyOf(other), other).toBeUndefined();
        }
    });

    it("has one tile on every side, and one at every point, however far out", () => {
        for (const [x, y] of [
            [0, 0],
            [-38, 1],
            [250_000, -300_000],
        ] as const) {
            const keys = tiles.keysIn({ x, y, width: 12, height: 12 });
            expect(keys.length).toBeGreaterThan(100);
            for (const key of keys) {
                const around = tiles.neighborsOf(key);
                expect(new Set(around).size).toBe(tiles.outlineOf(key).length);
                for (const neighbor of around) {
                    expect(tiles.neighborsOf(neighbor)).toContain(key);
                }
                const center = tiles.centerOf(key);
                expect(tiles.at(center.x, center.y)).toBe(key);
            }
        }
    });

    it("has nothing to say about a board that is not a part of the tiling", () => {
        const [first, ...others] = cells;
        const moved = { ...first!, center: { x: first!.center.x + 0.01, y: first!.center.y } };
        expect(createWindowTiles({ cells: [moved, ...others], windows })).toBeNull();
        const renamed = { ...first!, kind: "other" };
        expect(createWindowTiles({ cells: [renamed, ...others], windows })).toBeNull();
        expect(createWindowTiles({ cells })).toBeNull();
    });

    it("runs a wave outward from anywhere", () => {
        const wave = stepperFor("penrose-greenberg-hastings")!;
        const start = tiles.at(-900, 1200);
        const next = plane.step(planeCells([[start, 1]]), wave)!;
        const lit = [...next.keys].filter((_, at) => next.states[at] === 1);
        expect(lit.sort()).toEqual([...plane.neighborsOf(start)].sort());
    });
});
