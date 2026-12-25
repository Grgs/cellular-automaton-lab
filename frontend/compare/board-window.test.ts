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
    const frame = createBoardWindow(preview).frame(width, height, visibleCells);
    return [frame.x, frame.y, frame.width, frame.height].map(
        (value) => Math.round(value * 10) / 10,
    );
}

describe("board window", () => {
    it("shows the asked number of cells around the center, in the tile's shape", () => {
        expect(windowOf(patch({ x: 10, y: 10 }), [300, 300], 100)).toEqual([5, 5, 10, 10]);
        expect(windowOf(patch({ x: 10, y: 10 }), [400, 100], 64)).toEqual([2, 8, 16, 4]);
    });

    it("closes in where the patch would not fill the window", () => {
        // Seven cells from the left edge, so the window is fourteen cells wide.
        const [x, y, width, height] = windowOf(patch({ x: 7, y: 10 }), [300, 300], 400);
        expect(x).toBeCloseTo(0, 0);
        expect(y).toBeCloseTo(3, 0);
        expect(width).toBeCloseTo(14, 0);
        expect(height).toBeCloseTo(14, 0);
    });

    it("stops closing in on a patch too thin to fill any useful window", () => {
        const strip = patch({ x: 10, y: 0.5 }, (_x, y) => y === 0);
        const [, , width] = windowOf(strip, [300, 300], 400);
        expect(width).toBeCloseTo(Math.sqrt(150), 1);
    });

    it("shows all of a disk, with a little space around it", () => {
        const disk = { ...patch({ x: 10, y: 10 }), disk: true as const };
        expect(windowOf(disk, [300, 300], 9)).toEqual([-0.4, -0.4, 20.8, 20.8]);
        expect(windowOf(disk, [600, 300], 9)).toEqual([-10.8, -0.4, 41.6, 20.8]);
    });

    it("limits a view to the tiles, but shows a small board or a disk whole", () => {
        const square = createBoardWindow(patch({ x: 10, y: 10 })).limits(400, 200);
        expect(square.tallest).toBeCloseTo(10, 1);
        expect(square.place({ x: -9, y: -9, width: 16, height: 8 })).toMatchObject({ x: 0, y: 0 });

        const small = patch({ x: 3, y: 3 }, (x, y) => x < 6 && y < 6);
        expect(createBoardWindow(small).limits(300, 300).tallest).toBeCloseTo(6.24);
        const disk = { ...patch({ x: 10, y: 10 }), disk: true as const };
        expect(createBoardWindow(disk).limits(300, 300).tallest).toBeCloseTo(20.8);
    });
});
