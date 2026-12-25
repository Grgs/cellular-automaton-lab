import { describe, expect, it } from "vitest";

import type { TopologyPreview } from "../types/domain.js";
import { createBoardCopies } from "./wall-copies.js";
import { createRepeatingPlane, planeCells, samePlaneCells } from "./wall-plane.js";

/** Triangles that take turns, as on the triangle grid: two tiles with the same ids. */
function triangles(size: number): TopologyPreview {
    const units = Array.from({ length: size * size }, (_, index) => ({
        x: index % size,
        y: Math.floor(index / size),
    }));
    const indexOf = (x: number, y: number): number[] =>
        x >= 0 && y >= 0 && x < size && y < size ? [y * size + x] : [];
    return {
        topology_spec: { width: size, height: size },
        cells: units.map(({ x, y }) => ({
            id: `c:${x}:${y}`,
            kind: (x + y) % 2 === 0 ? "up" : "down",
            center: { x, y },
            vertices: [],
        })),
        neighbors: units.map(({ x, y }) => [
            ...indexOf(x - 1, y),
            ...indexOf(x + 1, y),
            ...indexOf(x, (x + y) % 2 === 0 ? y + 1 : y - 1),
        ]),
        repeats: {
            places: units.map(({ x, y }) => [(x + y) % 2, x, y]),
            unit: [1, 1],
            tiles: 1,
            shifted: false,
            skew: 0,
            checkerboard: true,
        },
    } as unknown as TopologyPreview;
}

function setup() {
    const preview = triangles(6);
    const copies = createBoardCopies(preview)!;
    return { preview, copies, plane: createRepeatingPlane(preview, copies)! };
}

describe("wall plane", () => {
    it("names cells anywhere, and tells which of them the tiling has", () => {
        const { plane } = setup();
        for (const id of ["c:0:0", "c:5:2", "c:-1:0", "c:-7:-20", "c:90001:-400000"]) {
            expect(plane.idOf(plane.keyOf(id)!)).toBe(id);
        }
        expect(plane.indexOf(plane.keyOf("c:5:2")!)).toBe(17);
        expect(plane.indexOf(plane.keyOf("c:-1:2")!)).toBeUndefined();
        for (const id of ["c", "d:1:1", "1:1", "c:1:1:1x", "c:600000:0", "c:1.5:2", ""]) {
            expect(plane.keyOf(id)).toBeUndefined();
        }
    });

    it("finds a cell's neighbors by its tile, left of the board and above it too", () => {
        const { plane } = setup();
        const around = (id: string): string[] =>
            plane.neighborsOf(plane.keyOf(id)!).map(plane.idOf).sort();
        expect(around("c:-3:-3")).toEqual(["c:-2:-3", "c:-3:-2", "c:-4:-3"]);
        expect(around("c:-3:-4")).toEqual(["c:-2:-4", "c:-3:-5", "c:-4:-4"]);
    });

    it("goes back and forth between a cell and the one on the board it copies", () => {
        const { copies, plane } = setup();
        for (const id of ["c:0:0", "c:-1:4", "c:17:-9"]) {
            const key = plane.keyOf(id)!;
            const copy = plane.copyOf(key);
            expect(copies.block).toContain(copy.index);
            expect(plane.keyAt(copy)).toBe(key);
        }
    });

    it("compares cells whatever order they came in, each counted once", () => {
        const left = planeCells([
            [5, 1],
            [2, 3],
            [9, 0],
            [5, 1],
        ]);
        expect([...left.keys]).toEqual([2, 5]);
        const pair = [
            [2, 3],
            [5, 1],
        ] as const;
        expect(samePlaneCells(left, planeCells(pair))).toBe(true);
        expect(samePlaneCells(left, planeCells([...pair, [6, 1]]))).toBe(false);
    });
});
