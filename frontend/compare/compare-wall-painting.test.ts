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
