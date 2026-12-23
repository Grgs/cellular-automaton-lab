import { describe, expect, it } from "vitest";

import { runAtlasBoard } from "./atlas-board.js";
import type { TopologyPreview } from "../types/domain.js";

/** A square grid with eight neighbors per cell. */
function lifePreview(side: number): TopologyPreview {
    const cells = Array.from({ length: side * side }, (_, index) => ({
        x: index % side,
        y: Math.floor(index / side),
    }));
    return {
        topology_revision: "t",
        center: { x: side / 2, y: side / 2 },
        topology_spec: {} as TopologyPreview["topology_spec"],
        cells: cells.map(({ x, y }) => ({
            id: `${x}:${y}`,
            kind: "cell",
            center: { x: x + 0.5, y: y + 0.5 },
            vertices: [
                { x, y },
                { x: x + 1, y },
                { x: x + 1, y: y + 1 },
                { x, y: y + 1 },
            ],
        })),
        neighbors: cells.map(({ x, y }) =>
            [-1, 0, 1].flatMap((dy) =>
                [-1, 0, 1].flatMap((dx) => {
                    const inside = x + dx >= 0 && x + dx < side && y + dy >= 0 && y + dy < side;
                    return (dx !== 0 || dy !== 0) && inside ? [(y + dy) * side + x + dx] : [];
                }),
            ),
        ),
    };
}

function seedAt(places: readonly (readonly [number, number])[], offset: number) {
    return Object.fromEntries(places.map(([x, y]) => [`${x + offset}:${y + offset}`, 1]));
}

const GLIDER = [
    [1, 0],
    [2, 1],
    [0, 2],
    [1, 2],
    [2, 2],
] as const;
const R_PENTOMINO = [
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
    [1, 2],
] as const;

describe("atlas board", () => {
    it("has no board for a rule the browser cannot step", () => {
        expect(runAtlasBoard(lifePreview(5), {}, "not-a-rule")).toBeNull();
    });

    it("says when a pattern dies out, freezes, or repeats", () => {
        const preview = lifePreview(12);
        expect(runAtlasBoard(preview, seedAt([[0, 0]], 5), "conway")).toMatchObject({
            fate: { kind: "extinct", generation: 1 },
            metEdge: false,
        });
        const corner = [
            [0, 0],
            [1, 0],
            [0, 1],
        ] as const;
        expect(runAtlasBoard(preview, seedAt(corner, 5), "conway")?.fate).toEqual({
            kind: "settled",
            generation: 1,
            period: 1,
        });
        const row = [
            [0, 0],
            [1, 0],
            [2, 0],
        ] as const;
        const blinker = runAtlasBoard(preview, seedAt(row, 5), "conway")!;
        expect(blinker.fate).toEqual({ kind: "settled", generation: 0, period: 2 });
        // It goes on repeating past the generations that were run.
        expect(blinker.statesAt(101)).toEqual(blinker.statesAt(1));
        expect(blinker.statesAt(101)).not.toEqual(blinker.statesAt(100));
    });

    it("tells a pattern that keeps changing from one that travels out of view", () => {
        const preview = lifePreview(50);
        expect(runAtlasBoard(preview, seedAt(R_PENTOMINO, 24), "conway")?.fate.kind).toBe(
            "changing",
        );
        const glider = runAtlasBoard(preview, seedAt(GLIDER, 29), "conway")!;
        const { fate } = glider;
        if (fate.kind !== "left") {
            throw new Error(`the glider should leave, not be ${fate.kind}`);
        }
        const isEmpty = (generation: number) =>
            glider.statesAt(generation).every((state) => state === 0);
        expect(isEmpty(fate.generation - 1)).toBe(false);
        expect(isEmpty(fate.generation)).toBe(true);
    });

    it("marks an ending that came after the pattern met the board's edge", () => {
        // A glider that runs into a corner turns into a block.
        expect(runAtlasBoard(lifePreview(12), seedAt(GLIDER, 5), "conway")).toMatchObject({
            fate: { kind: "settled", period: 1 },
            metEdge: true,
        });
    });
});
