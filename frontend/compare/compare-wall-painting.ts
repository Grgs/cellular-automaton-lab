/**
 * Painting on the wall. Drawing on a board changes only that board, which then
 * runs on its own timeline but on the shared clock, until it rejoins the others.
 *
 * This module owns the paintings, the stroke in progress, and paint undo. The
 * filmstrip view turns pointer events into strokes and draws the result.
 */

import type { BoardCopies } from "../standalone/wall-copies.js";
import type { TopologyFilmstrip, TopologyPreview } from "../types/domain.js";
import { createBoardShapes, type BoardShapes } from "./board-cells.js";
import {
    BoardTimeline,
    createBoardGrid,
    type BoardEdit,
    type BoardGrid,
    type SparseCells,
} from "./board-timeline.js";

export const PAINT_BRUSH_SIZES = [1, 2, 3] as const;
const MAX_UNDO = 100;

/** The painted boards by geometry. Immutable, so wall history can hold one. */
export type WallPaintings = ReadonlyMap<string, BoardTimeline>;

/** What a press on the enlarged board does. Moving and inspecting draw nothing. */
export type PaintToolKind = "pen" | "line" | "rectangle" | "fill" | "eraser" | "move" | "inspect";

export interface PaintTool {
    kind: PaintToolKind;
    brushSize: number;
    /** The state the pen draws. */
    state: number;
    /** Whether drawing on a cell draws on all its copies, where the tiling repeats. */
    kaleidoscope: boolean;
}

/** What painting needs to know about a board on the wall. */
export interface PaintableBoard {
    tiling: TopologyFilmstrip;
    preview: TopologyPreview;
}

/** One painting change. Immutable, so wall history can hold these too. */
export interface PaintAction {
    readonly geometry: string;
    readonly before: BoardTimeline | null;
    readonly after: BoardTimeline | null;
}

/** Everything drawn on the wall, with the changes on either side. */
export interface WallDrawings {
    readonly paintings: WallPaintings;
    /** The painting changes that can be undone, oldest first. */
    readonly undoable: readonly PaintAction[];
    /** The undone painting changes that can be redone, the next one last. */
    readonly redoable: readonly PaintAction[];
}

interface Stroke {
    geometry: string;
    generation: number;
    kind: PaintToolKind;
    /** Set while drawing on every copy of a cell. */
    copies: BoardCopies | null;
    /** The board on screen when the stroke started. */
    shown: Uint8Array;
    /** Where the stroke started, and what it draws on: a line is redrawn as it stretches. */
    start: number;
    before: Uint8Array;
    cells: Uint8Array;
    state: number;
    brushSize: number;
}

export interface WallPaintingOptions {
    /** Null while the board is missing or its preview has not arrived. */
    getBoard(geometry: string): PaintableBoard | null;
    /** A board was painted or rejoined, or changed by undo or redo. */
    onChange(geometry: string, byHistory: boolean): void;
}

export interface WallPainting {
    readonly tool: PaintTool;
    /** Start over for a new run under `ruleName`, optionally with drawings to carry on from. */
    reset(ruleName: string, drawings?: Partial<WallDrawings>): void;
    paintings(): WallPaintings;
    drawings(): WallDrawings;
    /** Run a board from its own edits, as when a new rule takes over a drawing. */
    start(geometry: string, edits: readonly BoardEdit[]): void;
    /** A board's non-zero cells at any generation, with a stroke in progress included. */
    cellsAt(tiling: TopologyFilmstrip, generation: number): Readonly<SparseCells>;
    /**
     * How many cells of a board, or how many of those in `within`, are not dead at a
     * generation, a stroke in progress included.
     */
    populationAt(
        tiling: TopologyFilmstrip,
        generation: number,
        within?: ReadonlySet<string>,
    ): number;
    /** Whether a board shows a kaleidoscope drawing, which runs as if it had no rim. */
    isKaleidoscope(geometry: string, generation: number): boolean;
    /** A board's copies, for a kaleidoscope drawing; null when it can have none. */
    copiesOn(geometry: string): BoardCopies | null;
    /** Whether a board only repeats itself from this generation on. */
    isSettled(geometry: string, generation: number): boolean;
    /** Start drawing; false when this board cannot be painted there. */
    beginStroke(
        geometry: string,
        generation: number,
        cellId: string,
        options: { toggle: boolean },
    ): boolean;
    /** `path` gives a line's or a rectangle's cells, where the view shows more than the board. */
    extendStroke(cellId: string, path?: readonly number[]): void;
    endStroke(): void;
    /** Drop the stroke in progress, leaving the board as it was. */
    cancelStroke(): void;
    isStroking(): boolean;
    /**
     * Replace a board's cells at a generation, with all copies of them for a
     * kaleidoscope; false when nothing would change.
     */
    draw(
        geometry: string,
        generation: number,
        cells: Readonly<SparseCells>,
        asKaleidoscope?: boolean,
    ): boolean;
    /** Drop a board's painting so it shows the shared run again. */
    rejoin(geometry: string): void;
    /** Forget a board that left the wall. Earlier strokes can no longer be undone. */
    forget(geometry: string): void;
    canUndo(): boolean;
    canRedo(): boolean;
    undo(): boolean;
    redo(): boolean;
}

function empty({ length }: Uint8Array): Uint8Array {
    return new Uint8Array(length);
}

export function createWallPainting(options: WallPaintingOptions): WallPainting {
    const tool: PaintTool = { kind: "pen", brushSize: 1, state: 1, kaleidoscope: false };
    let ruleName = "";
    let painted = new Map<string, BoardTimeline>();
    let grids = new WeakMap<TopologyPreview, BoardGrid | null>();
    const shapes = new WeakMap<TopologyPreview, BoardShapes>();
    let sharedTimelines = new WeakMap<TopologyFilmstrip, BoardTimeline>();
    let undoActions: readonly PaintAction[] = [];
    let redoActions: readonly PaintAction[] = [];
    let stroke: Stroke | null = null;

    function gridFor(preview: TopologyPreview): BoardGrid | null {
        let grid = grids.get(preview);
        if (grid === undefined) {
            grid = createBoardGrid(preview, ruleName);
            grids.set(preview, grid);
        }
        return grid;
    }

    function timelineFor({ tiling, preview }: PaintableBoard): BoardTimeline | null {
        const own = painted.get(tiling.geometry) ?? sharedTimelines.get(tiling);
        if (own) {
            return own;
        }
        const grid = gridFor(preview);
        const shared = grid && BoardTimeline.shared(grid, tiling.frames);
        if (shared) {
            sharedTimelines.set(tiling, shared);
        }
        return shared;
    }

    function show(geometry: string, timeline: BoardTimeline | null, byHistory = false): void {
        // A fresh map, so paintings handed to wall history never change.
        painted = new Map(painted);
        if (timeline) {
            painted.set(geometry, timeline);
        } else {
            painted.delete(geometry);
        }
        options.onChange(geometry, byHistory);
    }

    function act(geometry: string, after: BoardTimeline | null): void {
        const before = painted.get(geometry) ?? null;
        undoActions = [...undoActions, { geometry, before, after }].slice(-MAX_UNDO);
        redoActions = [];
        show(geometry, after);
    }

    function shapesFor(preview: TopologyPreview): BoardShapes {
        const known = shapes.get(preview) ?? createBoardShapes(preview);
        shapes.set(preview, known);
        return known;
    }

    /** The cells the tool covers now that the pointer is on `index`. */
    function covered(
        index: number,
        current: Stroke,
        preview: TopologyPreview,
        path?: readonly number[],
    ): readonly number[] {
        switch (current.kind) {
            case "line":
                return path ?? shapesFor(preview).line(current.start, index);
            case "rectangle":
                return path ?? shapesFor(preview).rectangle(current.start, index);
            case "fill":
                return shapesFor(preview).region(
                    current.before,
                    current.start,
                    current.copies?.neighbors,
                );
            default:
                return [index];
        }
    }

    function drawTo(
        index: number,
        grid: BoardGrid,
        current: Stroke,
        preview: TopologyPreview,
        path?: readonly number[],
    ): void {
        if (current.kind === "line" || current.kind === "rectangle") {
            current.cells = current.before.slice();
        }
        const { copies } = current;
        const neighbors = copies?.neighbors ?? grid.neighbors;
        const reached = new Set(covered(index, current, preview, path));
        for (let ring = 1; ring < current.brushSize; ring += 1) {
            for (const cell of [...reached]) {
                neighbors[cell]?.forEach((neighbor) => reached.add(neighbor));
            }
        }
        for (const cell of reached) {
            for (const copy of copies?.of(cell) ?? [cell]) {
                current.cells[copy] = current.state;
            }
        }
    }

    function copiesOn(geometry: string): BoardCopies | null {
        const board = options.getBoard(geometry);
        return (board && gridFor(board.preview)?.copies()) ?? null;
    }

    function cancelStroke(): void {
        stroke = null;
    }

    return {
        tool,
        reset(nextRuleName, { paintings, undoable = [], redoable = [] } = {}): void {
            ruleName = nextRuleName;
            painted = new Map(paintings);
            grids = new WeakMap();
            sharedTimelines = new WeakMap();
            undoActions = undoable;
            redoActions = redoable;
            stroke = null;
        },
        paintings: () => painted,
        drawings: () => ({ paintings: painted, undoable: undoActions, redoable: redoActions }),
        start(geometry, edits): void {
            const board = options.getBoard(geometry);
            const grid = board && gridFor(board.preview);
            if (grid) {
                show(geometry, BoardTimeline.fromEdits(grid, edits));
            }
        },
        cellsAt(tiling, generation): Readonly<SparseCells> {
            const { geometry, frames } = tiling;
            const known = frames[generation];
            const drawing = stroke?.geometry === geometry && stroke.generation === generation;
            if (known && !drawing && !painted.has(geometry)) {
                return known;
            }
            const board = options.getBoard(geometry);
            const grid = board && gridFor(board.preview);
            if (!grid) {
                return known ?? {};
            }
            const cells =
                drawing && stroke ? stroke.cells : timelineFor(board)?.cellsAt(generation);
            return cells ? grid.toSparse(cells) : {};
        },
        populationAt(tiling, generation, within): number {
            const { geometry, frames } = tiling;
            const known = frames[generation];
            const drawing = stroke?.geometry === geometry && stroke.generation === generation;
            if (drawing || (known && !painted.has(geometry))) {
                const ids = Object.keys(this.cellsAt(tiling, generation));
                return within ? ids.filter((id) => within.has(id)).length : ids.length;
            }
            const board = options.getBoard(geometry);
            return (board && timelineFor(board)?.populationAt(generation, within)) ?? 0;
        },
        isKaleidoscope: (geometry, generation) =>
            painted.get(geometry)?.isKaleidoscopeAt(generation) ?? false,
        copiesOn,
        isSettled(geometry, generation): boolean {
            const board = options.getBoard(geometry);
            // A board that cannot be stepped never changes.
            return (board && timelineFor(board)?.isSettledAt(generation)) ?? true;
        },
        beginStroke(geometry, generation, cellId, { toggle }): boolean {
            const board = options.getBoard(geometry);
            const grid = board && gridFor(board.preview);
            const index = grid?.indexOf(cellId);
            const current = board && timelineFor(board)?.cellsAt(generation);
            if (!grid || !current || index === undefined) {
                return false;
            }
            // The gallery shows no tools, so there a press always flips the cell.
            const kind = toggle ? "pen" : tool.kind;
            const drawn = toggle && current[index] !== 0 ? 0 : toggle ? 1 : tool.state;
            const copies = !toggle && tool.kaleidoscope ? grid.copies() : null;
            const isRepeating = copies?.isRepeating(current) ?? false;
            // On cells that do not repeat, a kaleidoscope starts from a clear board,
            // but there is nothing to erase from one.
            const before = copies && !isRepeating && kind !== "eraser" ? empty(current) : current;
            stroke = {
                geometry,
                generation,
                kind,
                copies: isRepeating || before !== current ? copies : null,
                shown: current,
                start: index,
                before,
                cells: before.slice(),
                state: kind === "eraser" ? 0 : drawn,
                // A filled area ends where its cells do.
                brushSize: toggle || kind === "fill" ? 1 : tool.brushSize,
            };
            drawTo(index, grid, stroke, board.preview);
            return true;
        },
        extendStroke(cellId, path): void {
            const board = stroke && options.getBoard(stroke.geometry);
            const grid = board && gridFor(board.preview);
            const index = grid?.indexOf(cellId);
            if (stroke && grid && index !== undefined && stroke.kind !== "fill") {
                drawTo(index, grid, stroke, board.preview, path);
            }
        },
        endStroke(): void {
            const finished = stroke;
            stroke = null;
            const changed = finished?.cells.some((state, cell) => state !== finished.shown[cell]);
            const board = finished && changed ? options.getBoard(finished.geometry) : null;
            const timeline = board && timelineFor(board);
            if (finished && timeline) {
                const { geometry, generation, cells, copies } = finished;
                act(geometry, timeline.paintedAt(generation, cells, copies !== null));
            }
        },
        cancelStroke,
        isStroking: () => stroke !== null,
        draw(geometry, generation, sparse, asKaleidoscope = false): boolean {
            const board = options.getBoard(geometry);
            const timeline = board && timelineFor(board);
            const cells = board && gridFor(board.preview)?.fromSparse(sparse);
            if (!timeline || !cells) {
                return false;
            }
            const copies = asKaleidoscope ? copiesOn(geometry) : null;
            if (copies) {
                for (const [cell, state] of [...cells.entries()].filter(([, state]) => state)) {
                    copies.of(cell).forEach((copy) => (cells[copy] = state));
                }
            }
            const shown = timeline.cellsAt(generation);
            const runsAlike =
                timeline.isKaleidoscopeAt(generation) === (copies !== null) ||
                cells.every((state) => state === 0);
            if (runsAlike && cells.every((state, cell) => state === shown[cell])) {
                return false;
            }
            act(geometry, timeline.paintedAt(generation, cells, copies !== null));
            return true;
        },
        rejoin(geometry): void {
            if (painted.has(geometry)) {
                act(geometry, null);
            }
        },
        forget(geometry): void {
            cancelStroke();
            undoActions = [];
            redoActions = [];
            if (painted.has(geometry)) {
                show(geometry, null);
            }
        },
        canUndo: () => undoActions.length > 0,
        canRedo: () => redoActions.length > 0,
        undo(): boolean {
            const action = stroke ? undefined : undoActions.at(-1);
            if (!action) {
                return false;
            }
            undoActions = undoActions.slice(0, -1);
            redoActions = [...redoActions, action];
            show(action.geometry, action.before, true);
            return true;
        },
        redo(): boolean {
            const action = stroke ? undefined : redoActions.at(-1);
            if (!action) {
                return false;
            }
            redoActions = redoActions.slice(0, -1);
            undoActions = [...undoActions, action];
            show(action.geometry, action.after, true);
            return true;
        },
    };
}
