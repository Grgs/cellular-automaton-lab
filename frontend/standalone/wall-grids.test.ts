import { describe, expect, it } from "vitest";

import { PENROSE_GRIDS, tiledPreview, tiledSetup } from "../test-helpers/tiled-board.js";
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

    it("reads names that count lines, whichever sector they give", () => {
        const { preview, plane } = tiledSetup(false, PENROSE_GRIDS);
        // As Python names them.
        expect(preview.cells.map(({ id }) => id)).toEqual(
            expect.arrayContaining(["rn:0:03:0_n1_n1_0_0", "rt:4:34:0_0_n1_n1_0"]),
        );
        for (const [index, { id }] of preview.cells.entries()) {
            expect(plane.keyOf(id)).toBe(plane.keyOn(index));
        }
        const far = plane.tiles.at(-70_000, 41_000);
        const id = plane.idOf(far);
        expect(id).toMatch(/^r[nt]:1:\d\d:[pn]\d+(_[pn]\d+){4}$/);
        expect(plane.keyOf(id)).toBe(far);
        const [prefix, , pair, lines = ""] = id.split(":");
        expect(plane.keyOf(`${prefix}:2:${pair}:${lines}`)).toBe(far);
        for (const other of [
            `${prefix === "rn" ? "rt" : "rn"}:1:${pair}:${lines}`,
            `${prefix}:1:${pair?.split("").reverse().join("")}:${lines}`,
            `${prefix}:1:00:${lines}`,
            `${prefix}:1:79:${lines}`,
            `${prefix}:1:${pair}:${lines}_0`,
            `${prefix}:1:${pair}:${lines.replace(/_[^_]*$/, "")}`,
            `${prefix}:1:${pair}:${lines.replace(/\d+/g, (line) => String(Number(line) + 1))}`,
            "rt:0:01:p900000000_0_0_0_0",
            "rt:0:01:",
            "h7thin:p1:p2",
        ]) {
            expect(plane.keyOf(other), other).toBeUndefined();
        }
    });

    it("always counts corners on a tiling that is made that way", () => {
        const { plane } = tiledSetup(false, { ...PENROSE_GRIDS, corners: true });
        const asked = tiledSetup(true, PENROSE_GRIDS).plane;
        const tile = plane.tiles.at(500, 500);
        expect(plane.neighborsOf(tile).length).toBeGreaterThan(4);
        expect(plane.neighborsOf(tile)).toEqual(asked.neighborsOf(tile));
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
