import { describe, expect, it, vi } from "vitest";

import { createWallPainting, type PaintableBoard } from "./compare-wall-painting.js";
import type { TopologyFilmstrip, TopologyPreview } from "../types/domain.js";

/** Five cells in a row. */
function board(geometry: string): PaintableBoard {
    const ids = ["a", "b", "c", "d", "e"];
    return {
        tiling: { geometry, frames: [{ a: 1 }, {}] } as unknown as TopologyFilmstrip,
        preview: {
            cells: ids.map((id, index) => ({
                id,
                kind: "cell",
                center: { x: index, y: 0 },
                vertices: [],
            })),
            neighbors: ids.map((_, index) =>
                [index - 1, index + 1].filter((cell) => cell >= 0 && cell < ids.length),
            ),
        } as unknown as TopologyPreview,
    };
}

function setup() {
    const boards = new Map(["one", "two"].map((name) => [name, board(name)]));
    const onChange = vi.fn();
    const painting = createWallPainting({
        getBoard: (geometry) => boards.get(geometry) ?? null,
        onChange,
    });
    painting.reset("conway");
    const draw = (geometry: string, cellId: string, toggle = false): void => {
        painting.beginStroke(geometry, 0, cellId, { toggle });
        painting.endStroke();
    };
    const cells = (geometry: string): object => painting.cellsAt(boards.get(geometry)!.tiling, 0);
    return { painting, boards, onChange, draw, cells };
}

/** A square grid with a rim, whose copies are 8 cells apart. */
function squareBoard(size: number): PaintableBoard {
    const places = Array.from(
        { length: size * size },
        (_, index) => [index % size, Math.floor(index / size)] as const,
    );
    return {
        tiling: { geometry: "square", frames: [{ "0:0": 1 }] } as unknown as TopologyFilmstrip,
        preview: {
            topology_spec: { width: size, height: size },
            cells: places.map(([x, y]) => ({
                id: `${x}:${y}`,
                kind: "cell",
                center: { x, y },
                vertices: [],
            })),
            neighbors: places.map(([x, y]) =>
                places.flatMap(([otherX, otherY], index) =>
                    Math.max(Math.abs(x - otherX), Math.abs(y - otherY)) === 1 ? [index] : [],
                ),
            ),
            repeats: {
                places: places.map(([x, y]) => [0, x, y]),
                unit: [1, 1],
                tiles: 1,
                shifted: false,
                skew: 0,
                checkerboard: false,
            },
        } as unknown as TopologyPreview,
    };
}

describe("kaleidoscope painting", () => {
    // Not a whole number of blocks, so the rim cuts through some.
    const SIZE = 20;
    const GLIDER = ["3:2", "4:3", "2:4", "3:4", "4:4"];

    function setupSquare(rule = "conway") {
        const square = squareBoard(SIZE);
        const painting = createWallPainting({ getBoard: () => square, onChange: vi.fn() });
        painting.reset(rule);
        painting.tool.kaleidoscope = true;
        const press = (cellId: string): void => {
            painting.beginStroke("square", 0, cellId, { toggle: false });
            painting.endStroke();
        };
        const lit = (generation: number): string[] =>
            Object.keys(painting.cellsAt(square.tiling, generation)).sort();
        return { painting, press, lit };
    }

    /** Whether every cell is as the ones 8 away from it, wherever both are on the board. */
    function isSymmetrical(lit: readonly string[]): boolean {
        const cells = new Set(lit);
        return lit.every((id) => {
            const [x = 0, y = 0] = id.split(":").map(Number);
            return [
                [x - 8, y],
                [x + 8, y],
                [x, y - 8],
                [x, y + 8],
            ].every(
                ([otherX = 0, otherY = 0]) =>
                    Math.min(otherX, otherY) < 0 ||
                    Math.max(otherX, otherY) >= SIZE ||
                    cells.has(`${otherX}:${otherY}`),
            );
        });
    }

    it("lights every copy of a cell, starting from a clear board, and undoes them together", () => {
        const { painting, press, lit } = setupSquare();
        press("9:10");
        const copies = [1, 9, 17].flatMap((x) => [2, 10, 18].map((y) => `${x}:${y}`));
        expect(lit(0)).toEqual(copies.sort());
        // Drawing on keeps what is there.
        press("0:0");
        expect(lit(0)).toHaveLength(18);

        painting.undo();
        painting.undo();
        expect(lit(0)).toEqual(["0:0"]);
    });

    it("stays symmetrical up to the rim, which a plain drawing does not", () => {
        const { painting, press, lit } = setupSquare();
        GLIDER.forEach(press);
        for (let generation = 0; generation <= 100; generation += 1) {
            expect(isSymmetrical(lit(generation))).toBe(true);
        }
        // A glider moves one cell on every fourth generation, off one side and back on.
        expect(lit(32)).toEqual(lit(0));
        expect(lit(4)).not.toEqual(lit(0));

        const cells = Object.fromEntries(lit(0).map((id) => [id, 1]));
        expect(painting.draw("square", 0, cells)).toBe(true);
        expect(painting.isKaleidoscope("square", 0)).toBe(false);
        expect(isSymmetrical(lit(32))).toBe(false);
    });

    it("fills past the rim, where the area goes on into the next copy", () => {
        const { painting, press, lit } = setupSquare();
        // Two walls that go on forever leave the rows between them connected, but
        // on the board alone the rim cuts the rows 17 to 19 off from the rest.
        for (let x = 0; x < 8; x += 1) {
            press(`${x}:0`);
        }
        painting.tool.kind = "fill";
        press("4:18");
        expect(lit(0)).toHaveLength(SIZE * SIZE);
    });

    it("draws the path it is given for a line that leaves the board", () => {
        const { painting, lit } = setupSquare();
        painting.tool.kind = "line";
        painting.beginStroke("square", 0, "0:0", { toggle: false });
        painting.extendStroke("3:0", [0, 1, 2, 3]);
        painting.extendStroke("1:0", [0, 1]);
        painting.endStroke();
        expect(lit(0)).toHaveLength(2 * 9);
    });

    it("survives a trip through the edits a refresh saves", () => {
        const { painting, press, lit } = setupSquare();
        GLIDER.forEach(press);
        const later = lit(30);
        const edits = painting.paintings().get("square")!.edits();
        painting.reset("conway");
        painting.start("square", JSON.parse(JSON.stringify(edits)) as typeof edits);
        expect(painting.isKaleidoscope("square", 5)).toBe(true);
        expect(lit(30)).toEqual(later);
    });

    it("erases only what is pressed on a board without copies", () => {
        const { painting, press, lit } = setupSquare();
        painting.tool.kind = "eraser";
        press("5:5");
        expect(lit(0)).toEqual(["0:0"]);
        press("0:0");
        expect(lit(0)).toEqual([]);
    });

    it("draws as usual under a rule that reads directions, or on a tiling that never repeats", () => {
        const { press, lit } = setupSquare("whirlpool");
        press("9:10");
        expect(lit(0)).toEqual(["0:0", "9:10"]);

        const { painting, draw, cells } = setup();
        painting.tool.kaleidoscope = true;
        draw("one", "c");
        expect(cells("one")).toEqual({ a: 1, c: 1 });
    });
});

describe("wall painting", () => {
    it("draws with the chosen state and brush, or flips one cell without tools", () => {
        const { painting, draw, cells } = setup();
        painting.tool.state = 3;
        painting.tool.brushSize = 2;

        draw("one", "c");
        expect(cells("one")).toEqual({ a: 1, b: 3, c: 3, d: 3 });

        draw("one", "c", true);
        expect(cells("one")).toEqual({ a: 1, b: 3, d: 3 });
        draw("one", "c", true);
        expect(cells("one")).toEqual({ a: 1, b: 3, c: 1, d: 3 });
    });

    it("ignores a stroke that changes nothing", () => {
        const { painting, onChange, draw } = setup();
        draw("one", "a");
        expect(onChange).not.toHaveBeenCalled();
        expect(painting.canUndo()).toBe(false);
    });

    it("undoes and redoes across boards, and a rejoin with them", () => {
        const { painting, draw, cells } = setup();
        draw("one", "b");
        draw("two", "c");
        painting.rejoin("one");
        expect([...painting.paintings().keys()]).toEqual(["two"]);

        expect(painting.undo()).toBe(true);
        expect(cells("one")).toEqual({ a: 1, b: 1 });
        painting.undo();
        expect(cells("two")).toEqual({ a: 1 });
        painting.undo();
        expect(painting.undo()).toBe(false);
        expect(painting.paintings().size).toBe(0);

        painting.redo();
        painting.redo();
        expect(cells("two")).toEqual({ a: 1, c: 1 });
        draw("two", "e");
        expect(painting.redo()).toBe(false);
    });

    it("reports undo and redo as available by the time a change is announced", () => {
        const { painting, onChange, draw } = setup();
        const seen: boolean[][] = [];
        onChange.mockImplementation(() => seen.push([painting.canUndo(), painting.canRedo()]));
        draw("one", "b");
        painting.undo();
        painting.redo();
        expect(seen).toEqual([
            [true, false],
            [false, true],
            [true, false],
        ]);
    });

    it("keeps paintings that were handed out unchanged", () => {
        const { painting, draw, cells } = setup();
        draw("one", "b");
        const kept = painting.paintings();
        draw("one", "c");
        draw("two", "c");
        expect([...kept.keys()]).toEqual(["one"]);

        painting.reset("conway", { paintings: kept });
        expect(cells("one")).toEqual({ a: 1, b: 1 });
        expect(painting.canUndo()).toBe(false);
    });

    it("forgets a board that left, with everything that could bring it back", () => {
        const { painting, draw } = setup();
        draw("one", "b");
        painting.forget("one");
        expect(painting.paintings().size).toBe(0);
        expect(painting.undo()).toBe(false);
    });

    it("refuses a rule the browser cannot step", () => {
        const { painting } = setup();
        painting.reset("not-a-rule");
        expect(painting.beginStroke("one", 0, "a", { toggle: true })).toBe(false);
    });
});
