import { describe, expect, it } from "vitest";

import { BoardTimeline, createBoardGrid, type BoardGrid } from "./board-timeline.js";
import type { TopologyPreview } from "../types/domain.js";

/** A 5x5 square grid with eight neighbors per cell, where a Life blinker turns. */
function lifePreview(): TopologyPreview {
    const places = Array.from({ length: 25 }, (_, index) => [index % 5, Math.floor(index / 5)]);
    return {
        topology_revision: "t",
        center: { x: 1, y: 1 },
        topology_spec: {} as TopologyPreview["topology_spec"],
        cells: places.map(([x, y]) => ({
            id: `${x}:${y}`,
            kind: "cell",
            center: { x: x!, y: y! },
            vertices: [],
        })),
        neighbors: places.map(([x, y]) =>
            places.flatMap(([otherX, otherY], index) => {
                const distance = Math.max(Math.abs(x! - otherX!), Math.abs(y! - otherY!));
                return distance === 1 ? [index] : [];
            }),
        ),
    };
}

const ACROSS = { "1:2": 1, "2:2": 1, "3:2": 1 };
const DOWN = { "2:1": 1, "2:2": 1, "2:3": 1 };

function lifeGrid(): BoardGrid {
    return createBoardGrid(lifePreview(), "conway")!;
}

describe("board timeline", () => {
    it("has no grid for a rule the browser cannot step", () => {
        expect(createBoardGrid(lifePreview(), "not-a-rule")).toBeNull();
    });

    it("steps on from the known frames", () => {
        const grid = lifeGrid();
        const shared = BoardTimeline.shared(grid, [ACROSS, DOWN]);

        expect(grid.toSparse(shared.cellsAt(0))).toEqual(ACROSS);
        expect(grid.toSparse(shared.cellsAt(7))).toEqual(DOWN);
        expect(grid.toSparse(shared.cellsAt(8))).toEqual(ACROSS);
    });

    it("is the same after a trip through its edits", () => {
        const grid = lifeGrid();
        const drawn = BoardTimeline.shared(grid, [ACROSS])
            .paintedAt(5, grid.fromSparse({ "0:0": 1, "0:1": 1, "1:0": 1 }))
            // Earlier than the drawing before it, which it replaces from here on.
            .paintedAt(3, grid.fromSparse(ACROSS))
            .paintedAt(8, grid.fromSparse({ "4:4": 3 }));

        const copy = BoardTimeline.fromEdits(
            lifeGrid(),
            JSON.parse(JSON.stringify(drawn.edits())) as ReturnType<typeof drawn.edits>,
        );

        for (let generation = 0; generation <= 10; generation += 1) {
            expect(copy.cellsAt(generation)).toEqual(drawn.cellsAt(generation));
        }
    });

    it("settles when a board repeats, freezes, or dies out", () => {
        const grid = lifeGrid();
        const blinker = BoardTimeline.shared(grid, [ACROSS]);
        expect([0, 1, 2].map((generation) => blinker.isSettledAt(generation))).toEqual([
            false,
            false,
            true,
        ]);
        const lone = BoardTimeline.shared(grid, [{ "2:2": 1 }]);
        expect([1, 2].map((generation) => lone.isSettledAt(generation))).toEqual([false, true]);
    });

    it("runs from a painting and keeps what came before it", () => {
        const grid = lifeGrid();
        const shared = BoardTimeline.shared(grid, [ACROSS, DOWN]);
        const painted = shared.paintedAt(3, grid.fromSparse(ACROSS));

        expect(grid.toSparse(painted.cellsAt(2))).toEqual(ACROSS);
        expect(grid.toSparse(painted.cellsAt(3))).toEqual(ACROSS);
        expect(grid.toSparse(painted.cellsAt(4))).toEqual(DOWN);
        expect(grid.toSparse(shared.cellsAt(3))).toEqual(DOWN);
    });

    it("drops a later edit when an earlier generation is painted", () => {
        const grid = lifeGrid();
        const later = BoardTimeline.shared(grid, [ACROSS, DOWN]).paintedAt(
            4,
            grid.fromSparse({ "0:0": 1 }),
        );
        const earlier = later.paintedAt(2, grid.fromSparse(DOWN));

        expect(grid.toSparse(earlier.cellsAt(1))).toEqual(DOWN);
        expect(grid.toSparse(earlier.cellsAt(2))).toEqual(DOWN);
        expect(grid.toSparse(earlier.cellsAt(4))).toEqual(DOWN);
        expect(grid.toSparse(later.cellsAt(4))).toEqual({ "0:0": 1 });
    });

    it("counts live cells, painted ones included", () => {
        const grid = lifeGrid();
        const shared = BoardTimeline.shared(grid, [ACROSS]);
        expect(shared.populationAt(0)).toBe(3);
        expect(shared.populationAt(9)).toBe(3);

        const painted = shared.paintedAt(4, grid.fromSparse({ "0:0": 1 }));
        expect(painted.populationAt(3)).toBe(3);
        expect(painted.populationAt(4)).toBe(1);
        expect(painted.populationAt(5)).toBe(0);
    });

    it("counts live cells within a part of the board", () => {
        const grid = lifeGrid();
        const shared = BoardTimeline.shared(grid, [ACROSS, DOWN]);
        const [first = "", second = ""] = Object.keys(ACROSS);
        expect(shared.populationAt(0, new Set([first, second]))).toBe(2);
        expect(shared.populationAt(0, new Set())).toBe(0);
        // Counts for one part do not stand in for another, or for the whole.
        expect(shared.populationAt(0, new Set([first]))).toBe(1);
        expect(shared.populationAt(0)).toBe(3);
    });
});
