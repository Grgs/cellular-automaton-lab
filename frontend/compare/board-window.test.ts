import { describe, expect, it } from "vitest";

import type { TopologyPreview } from "../types/domain.js";
import { createBoardWindow } from "./board-window.js";

/** Unit squares wherever `isCell` says so on a 20x20 grid. */
function patch(
    center: { x: number; y: number },
    isCell: (x: number, y: number) => boolean = () => true,
): TopologyPreview {
    const places = Array.from({ length: 400 }, (_, index) => ({
        x: index % 20,
        y: Math.floor(index / 20),
    })).filter(({ x, y }) => isCell(x, y));
    return {
        topology_revision: "t",
        topology_spec: {} as TopologyPreview["topology_spec"],
        center,
        neighbors: places.map(() => []),
        cells: places.map(({ x, y }) => ({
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
    };
}

function windowOf(
    preview: TopologyPreview,
    [width, height]: [number, number],
    visibleCells: number,
): number[] {
    return createBoardWindow(preview)
        .viewBox(width, height, visibleCells)
        .split(" ")
        .map((value) => Math.round(Number(value) * 10) / 10);
}

describe("board window", () => {
    it("shows the asked number of cells around the center, in the tile's shape", () => {
        expect(windowOf(patch({ x: 10, y: 10 }), [300, 300], 100)).toEqual([5, 5, 10, 10]);
        expect(windowOf(patch({ x: 10, y: 10 }), [400, 100], 64)).toEqual([2, 8, 16, 4]);
    });

    it("closes in where the patch would not fill the window", () => {
        // Four cells from the left edge, so the window is eight cells wide.
        const [x, y, width, height] = windowOf(patch({ x: 4, y: 10 }), [300, 300], 400);
        expect(x).toBeCloseTo(0, 0);
        expect(y).toBeCloseTo(6, 0);
        expect(width).toBeCloseTo(8, 0);
        expect(height).toBeCloseTo(8, 0);
    });

    it("stops closing in on a patch too thin to fill any useful window", () => {
        const strip = patch({ x: 10, y: 0.5 }, (_x, y) => y === 0);
        const [, , width] = windowOf(strip, [300, 300], 400);
        expect(width).toBeCloseTo(20 / 3.5, 0);
    });
});
