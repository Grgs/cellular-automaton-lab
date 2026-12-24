import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TopologyPreview } from "../types/domain.js";
import { createBoardCanvas } from "./board-canvas.js";

const square = (id: string, x: number): TopologyPreview["cells"][number] => ({
    id,
    kind: "square",
    center: { x: x + 0.5, y: 0.5 },
    vertices: [
        { x, y: 0 },
        { x: x + 1, y: 0 },
        { x: x + 1, y: 1 },
        { x, y: 1 },
    ],
});
const preview = {
    cells: [square("a", 0), square("b", 1), square("far", 50)],
    neighbors: [[1], [0], []],
} as unknown as TopologyPreview;
const FRAME = { x: 0, y: 0, width: 2, height: 1 };

/** The colors filled on each canvas, in order. */
let fills: Map<HTMLCanvasElement, string[]>;
/** The width of every line drawn. */
let lines: number[];

beforeEach(() => {
    fills = new Map();
    lines = [];
    vi.stubGlobal(
        "Path2D",
        class {
            moveTo(): void {}
            lineTo(): void {}
            closePath(): void {}
        },
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
        this: HTMLCanvasElement,
    ) {
        const drawn = fills.get(this) ?? [];
        fills.set(this, drawn);
        const context = {
            fillStyle: "",
            fill: () => drawn.push(context.fillStyle),
            lineWidth: 0,
            stroke: () => lines.push(context.lineWidth),
            setTransform: vi.fn(),
            resetTransform: vi.fn(),
            clearRect: vi.fn(),
            drawImage: vi.fn(),
            save: vi.fn(),
            restore: vi.fn(),
        };
        return context as unknown as RenderingContext;
    } as typeof HTMLCanvasElement.prototype.getContext);
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe("createBoardCanvas", () => {
    const colorOf = (state: number): string => `state-${state}`;
    const setup = () => {
        const board = createBoardCanvas(preview, (color) => color);
        return { board, drawn: (): string[] => fills.get(board.element) ?? [] };
    };

    it("draws the live cells in view once the board has a size", () => {
        const { board, drawn } = setup();
        board.draw({ a: 1, b: 2, far: 1 }, colorOf);
        expect(drawn()).toEqual([]);

        board.fit(FRAME, 200, 100);

        expect(drawn()).toEqual(["state-1", "state-2"]);
        expect([board.element.width, board.element.height]).toEqual([200, 100]);
        // The empty tiling, drawn apart, also leaves out the cell beyond the frame.
        const [empty] = [...fills].filter(([canvas]) => canvas !== board.element);
        expect(empty?.[1]).toHaveLength(2);
    });

    it("draws again only when the cells or their colors change", () => {
        const { board, drawn } = setup();
        board.fit(FRAME, 200, 100);
        board.draw({ a: 1 }, colorOf);
        board.draw({ a: 1 }, colorOf);
        expect(drawn()).toEqual(["state-1"]);

        board.draw({ a: 2 }, colorOf);
        board.draw({ a: 2 }, () => "another rule");
        expect(drawn()).toEqual(["state-1", "state-2", "another rule"]);
    });

    it("thins the lines of cells that the usual line would fill", () => {
        const { board } = setup();
        board.fit(FRAME, 200, 100);
        expect(lines).toEqual([0.008, 0.008]);
        lines = [];
        board.fit(FRAME, 4, 2);
        expect(lines).toEqual([0.1, 0.1]);
    });

    it("keeps sharp on a screen of another density", () => {
        const { board } = setup();
        board.fit(FRAME, 200, 100);
        vi.stubGlobal("devicePixelRatio", 2);
        board.draw({ a: 1 }, colorOf);
        expect(board.element.width).toBe(400);
    });
});
