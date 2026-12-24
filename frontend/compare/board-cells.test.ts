import { describe, expect, it } from "vitest";

import type { TopologyPreview } from "../types/domain.js";
import { createBoardShapes, createCellFinder } from "./board-cells.js";

const SIDE = 6;

/** A square board whose cell (x, y) has index `y * SIDE + x`. */
function squareBoard(): TopologyPreview {
    const places = Array.from({ length: SIDE * SIDE }, (_, index) => ({
        x: index % SIDE,
        y: Math.floor(index / SIDE),
    }));
    return {
        cells: places.map(({ x, y }) => ({
            id: `c:${x}:${y}`,
            kind: "square",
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
                Math.abs(other.x - x) + Math.abs(other.y - y) === 1 ? [index] : [],
            ),
        ),
    } as unknown as TopologyPreview;
}

const at = (x: number, y: number): number => y * SIDE + x;
const sorted = (cells: number[]): number[] => [...cells].sort((a, b) => a - b);

describe("cell finder", () => {
    it("finds the cell at a point and nothing off the board", () => {
        const finder = createCellFinder(squareBoard().cells);
        expect(finder.cellWidth).toBeCloseTo(1);
        expect(finder.at(2.5, 3.5)).toBe(at(2, 3));
        expect(finder.at(-1, 2)).toBe(-1);
        expect(finder.at(SIDE + 0.5, 2)).toBe(-1);
    });
});

describe("board shapes", () => {
    const shapes = createBoardShapes(squareBoard());

    it("joins two cells with the cells between them", () => {
        expect(sorted(shapes.line(at(1, 2), at(4, 2)))).toEqual([1, 2, 3, 4].map((x) => at(x, 2)));
        expect(shapes.line(at(3, 3), at(3, 3))).toEqual([at(3, 3)]);
        const diagonal = shapes.line(at(0, 0), at(3, 3));
        expect(diagonal).toEqual(expect.arrayContaining([at(0, 0), at(1, 1), at(3, 3)]));
    });

    it("does not step over cells far smaller than the average", () => {
        const { cells, neighbors } = squareBoard();
        // A sliver between the first two columns of the third row.
        const [x, y, width] = [1, 2.45, 0.1];
        const sliver = {
            id: "sliver",
            kind: "square",
            center: { x: x + width / 2, y: y + width / 2 },
            vertices: [
                { x, y },
                { x: x + width, y },
                { x: x + width, y: y + width },
                { x, y: y + width },
            ],
        };
        const board = { cells: [sliver, ...cells], neighbors } as unknown as TopologyPreview;
        expect(createBoardShapes(board).line(at(0, 2) + 1, at(3, 2) + 1)).toContain(0);
    });

    it("outlines the rectangle between two corners, whichever way it was dragged", () => {
        const outline = sorted([
            ...[1, 2, 3, 4].flatMap((x) => [at(x, 1), at(x, 3)]),
            at(1, 2),
            at(4, 2),
        ]);
        expect(sorted(shapes.rectangle(at(1, 1), at(4, 3)))).toEqual(outline);
        expect(sorted(shapes.rectangle(at(4, 3), at(1, 1)))).toEqual(outline);
    });

    it("fills the area that shares the state it started on", () => {
        const cells = new Uint8Array(SIDE * SIDE);
        for (let y = 0; y < SIDE; y += 1) {
            cells[at(2, y)] = 1;
        }
        expect(shapes.region(cells, at(0, 0))).toHaveLength(2 * SIDE);
        expect(shapes.region(cells, at(5, 5))).toHaveLength(3 * SIDE);
        expect(sorted(shapes.region(cells, at(2, 0)))).toEqual(
            Array.from({ length: SIDE }, (_, y) => at(2, y)),
        );
    });
});
