import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBoardCopies } from "../standalone/wall-copies.js";
import type { TopologyPreview } from "../types/domain.js";
import { createEndlessCanvas } from "./board-endless-canvas.js";
import { createEndlessTiling } from "./board-endless.js";

const SIZE = 16;
/** Each row of this board of parallelograms lies half a cell further right. */
const SKEW = 0.5;

function skewedBoard(): TopologyPreview {
    const places = Array.from({ length: SIZE * SIZE }, (_, index): [number, number, number] => [
        0,
        index % SIZE,
        Math.floor(index / SIZE),
    ]);
    return {
        topology_spec: { width: SIZE, height: SIZE },
        cells: places.map(([, column, y]) => {
            const x = column + y * SKEW;
            return {
                id: `${column}:${y}`,
                kind: "cell",
                center: { x: x + 0.5 + SKEW / 2, y: y + 0.5 },
                vertices: [
                    { x, y },
                    { x: x + 1, y },
                    { x: x + 1 + SKEW, y: y + 1 },
                    { x: x + SKEW, y: y + 1 },
                ],
            };
        }),
        neighbors: places.map(([, column, y]) =>
            places.flatMap(([, otherColumn, otherY], index) =>
                Math.abs(column - otherColumn) + Math.abs(y - otherY) === 1 ? [index] : [],
            ),
        ),
        repeats: {
            places,
            unit: [1, 1],
            tiles: 1,
            shifted: false,
            skew: SKEW,
            checkerboard: false,
        },
    } as unknown as TopologyPreview;
}

function setup() {
    const preview = skewedBoard();
    const copies = createBoardCopies(preview);
    if (!copies) {
        throw new Error("the board repeats");
    }
    return { preview, copies, tiling: createEndlessTiling(preview, copies) };
}

/** The center of the cell at this column and row of the plane. */
const centerOf = (column: number, row: number): { x: number; y: number } => ({
    x: column + row * SKEW + 0.5 + SKEW / 2,
    y: row + 0.5,
});
const modulo = (value: number): number => ((value % 8) + 8) % 8;

describe("endless tiling", () => {
    it("finds the cell anywhere, near the board or far from it", () => {
        const { preview, tiling } = setup();
        expect(tiling.cellArea).toBeCloseTo(1);
        for (const [column, row] of [
            [3, 4],
            [15, 15],
            [-1, -1],
            [-8, 23],
            [100_003, -70_002],
        ] as const) {
            const { x, y } = centerOf(column, row);
            const found = tiling.at(x + 0.3, y - 0.2);
            expect(preview.cells[found?.index ?? -1]?.id).toBe(`${modulo(column)}:${modulo(row)}`);
            expect(found?.center.x).toBeCloseTo(x);
            expect(found?.center.y).toBeCloseTo(y);
        }
    });

    it("follows a line across copies instead of the short way on the board", () => {
        const { preview, tiling } = setup();
        const place = (column: number, row: number) => {
            const { x, y } = centerOf(column, row);
            return tiling.at(x, y)!;
        };
        const ids = (cells: number[]): (string | undefined)[] =>
            cells.map((index) => preview.cells[index]?.id).sort();
        // Six cells, over the edge from one block to the next.
        expect(ids(tiling.line(place(5, 30), place(10, 30)))).toEqual(
            ["0:6", "1:6", "2:6", "5:6", "6:6", "7:6"].sort(),
        );
        expect(tiling.rectangle(place(6, 6), place(9, 6))).toHaveLength(4);
    });

    it("outlines a cell far away with all its neighbors around it", () => {
        const { tiling } = setup();
        // On the board this one is a copy of a corner, which lacks two of them.
        const { x, y } = centerOf(800, -1600);
        const centers = tiling.outlines(tiling.at(x, y)!).map((vertices) => ({
            x: vertices.reduce((total, vertex) => total + vertex.x, 0) / 4,
            y: vertices.reduce((total, vertex) => total + vertex.y, 0) / 4,
        }));
        expect(centers).toHaveLength(5);
        expect(centers[0]).toEqual({ x, y });
        for (const [column, row] of [
            [799, -1600],
            [801, -1600],
            [800, -1601],
            [800, -1599],
        ] as const) {
            expect(centers).toContainEqual(centerOf(column, row));
        }
    });

    it("lists every block that reaches into a frame", () => {
        const { copies, tiling } = setup();
        const frame = { x: -40, y: 90, width: 30, height: 20 };
        const blocks = tiling.blocksIn(frame).map(({ x, y }) => `${x}:${y}`);
        expect(new Set(blocks).size).toBe(blocks.length);
        for (let x = frame.x; x <= frame.x + frame.width; x += 0.7) {
            for (let y = frame.y; y <= frame.y + frame.height; y += 0.7) {
                const row = Math.floor(y / copies.down[1]);
                const column = Math.floor((x - y * SKEW) / copies.across);
                expect(blocks).toContain(
                    `${column * copies.across + row * copies.down[0]}:${row * copies.down[1]}`,
                );
            }
        }
    });
});

describe("endless canvas", () => {
    /** What each canvas was asked to paint, in order. */
    let painted: { fills: string[]; clips: number[][]; moves: number[][] };

    beforeEach(() => {
        painted = { fills: [], clips: [], moves: [] };
        vi.stubGlobal(
            "Path2D",
            class {
                moveTo(): void {}
                lineTo(): void {}
                closePath(): void {}
            },
        );
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => {
            const context = {
                fillStyle: "",
                fill: () => painted.fills.push(context.fillStyle),
                stroke: vi.fn(),
                rect: (...area: number[]) => painted.clips.push(area),
                clip: vi.fn(),
                beginPath: vi.fn(),
                setTransform: vi.fn(),
                resetTransform: vi.fn(),
                clearRect: vi.fn(),
                save: vi.fn(),
                restore: vi.fn(),
                drawImage: (_: unknown, ...to: number[]) => painted.moves.push(to),
            };
            return context;
        }) as unknown as typeof HTMLCanvasElement.prototype.getContext);
    });
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it("paints each color once per block in view, and again only when cells change", () => {
        const { preview, tiling } = setup();
        const canvas = createEndlessCanvas(preview, tiling, (color) => color);
        const frame = { x: 1000, y: 1000, width: 20, height: 10 };
        canvas.fit(frame, 200, 100);
        painted.fills = [];

        const cells = { "0:0": 1, "8:0": 1, "3:3": 2, "11:3": 2 };
        canvas.draw(cells, (state) => `state-${state}`);
        const blocks = tiling.blocksIn({ x: 999.9, y: 999.9, width: 20.2, height: 10.2 }).length;
        expect(painted.fills.filter((color) => color === "state-1")).toHaveLength(blocks);
        expect(painted.fills.filter((color) => color === "state-2")).toHaveLength(blocks);

        painted.fills = [];
        canvas.draw({ ...cells }, (state) => `state-${state}`);
        expect(painted.fills).toEqual([]);
    });

    it("paints only what comes into view when the view moves", () => {
        const { preview, tiling } = setup();
        const canvas = createEndlessCanvas(preview, tiling, (color) => color);
        const frame = { x: 0, y: 0, width: 20, height: 10 };
        canvas.fit(frame, 200, 100);
        expect(painted.clips).toEqual([]);

        canvas.fit({ ...frame, x: 3, y: -1 }, 200, 100);
        // 10 pixels per unit: the old picture shifts, and two strips are new.
        expect(painted.moves).toContainEqual([-30, 10]);
        expect(painted.clips).toEqual([
            [170, 0, 30, 100],
            [0, 0, 170, 10],
        ]);

        painted.clips = [];
        canvas.fit({ x: 3, y: -1, width: 10, height: 5 }, 200, 100);
        expect(painted.clips).toEqual([]);
    });
});
