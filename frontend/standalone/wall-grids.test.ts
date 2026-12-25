import { describe, expect, it } from "vitest";

import { tiledPreview, tiledSetup } from "../test-helpers/tiled-board.js";
import { createGridTiles } from "./wall-grids.js";
import { stepperFor } from "./wall-engine.js";
import { planeCells } from "./wall-plane.js";

describe("tiles from line grids", () => {
    it("reads the name of any tile, and of nothing else", () => {
        const { preview, plane } = tiledSetup();
        for (const [index, { id }] of preview.cells.entries()) {
            expect(plane.keyOf(id)).toBe(plane.keyOn(index));
        }
        const far = plane.tiles.at(-70_000, 41_000);
        const id = plane.idOf(far);
        expect(id).toMatch(/^h7(thin|med|wide):n\d+:p\d+$/);
        expect(plane.keyOf(id)).toBe(far);
        expect(plane.indexOf(far)).toBeUndefined();
        // Rounded another way, it is still the same tile.
        const [prefix, x = "", y] = id.split(":");
        expect(plane.keyOf(`${prefix}:n${Number(x.slice(1)) + 1}:${y}`)).toBe(far);
        for (const other of [
            `${prefix}:n${Number(x.slice(1)) + 9000}:${y}`,
            `other:${x}:${y}`,
            `${prefix}:${x}`,
            "h7thin:p9000000000000:0",
            "c:1:2",
            "",
        ]) {
            expect(plane.keyOf(other)).toBeUndefined();
        }
    });

    it("has nothing to say about a board that is not a part of the tiling", () => {
        const preview = tiledPreview(3);
        const [first, ...others] = preview.cells;
        const moved = { ...first!, center: { x: first!.center.x + 0.01, y: first!.center.y } };
        expect(createGridTiles({ ...preview, cells: [moved, ...others] })).toBeNull();
        const renamed = { ...first!, kind: "other" };
        expect(createGridTiles({ ...preview, cells: [renamed, ...others] })).toBeNull();
        expect(createGridTiles({ cells: preview.cells })).toBeNull();
    });

    it("counts tiles at the corners too when the board does", () => {
        const { plane } = tiledSetup(true);
        const start = plane.tiles.at(500, 500);
        const around = plane.neighborsOf(start);
        expect(around).toEqual(expect.arrayContaining([...plane.tiles.neighborsOf(start)]));
        expect(around.length).toBeGreaterThan(4);
        expect(new Set(around).size).toBe(around.length);
        expect(around).not.toContain(start);
        for (const neighbor of around) {
            expect(plane.neighborsOf(neighbor)).toContain(start);
        }
    });

    it("runs a wave outward from anywhere", () => {
        const { plane } = tiledSetup();
        const wave = stepperFor("penrose-greenberg-hastings")!;
        const start = plane.tiles.at(-900, 1200);
        const next = plane.step(planeCells([[start, 1]]), wave)!;
        const lit = [...next.keys].filter((_, at) => next.states[at] === 1);
        expect(lit.sort()).toEqual([...plane.neighborsOf(start)].sort());
    });
});
