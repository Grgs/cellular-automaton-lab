/**
 * Painting on the wall. Drawing on a board changes only that board, which then
 * runs on its own timeline but on the shared clock, until it rejoins the others.
 *
 * This module owns the paintings, the stroke in progress, and paint undo. The
 * filmstrip view turns pointer events into strokes and draws the result.
 */

import type { TopologyFilmstrip, TopologyPreview } from "../types/domain.js";
import {
    BoardTimeline,
    createBoardGrid,
    type BoardGrid,
    type SparseCells,
} from "./board-timeline.js";

export const PAINT_BRUSH_SIZES = [1, 2, 3] as const;
const MAX_UNDO = 100;

/** The painted boards by geometry. Immutable, so wall history can hold one. */
export type WallPaintings = ReadonlyMap<string, BoardTimeline>;

export interface PaintTool {
    erase: boolean;
    brushSize: number;
    /** The state the pen draws. */
    state: number;
}

/** What painting needs to know about a board on the wall. */
export interface PaintableBoard {
    tiling: TopologyFilmstrip;
    preview: TopologyPreview;
}

interface PaintAction {
    geometry: string;
    before: BoardTimeline | null;
    after: BoardTimeline | null;
}

interface Stroke {
    geometry: string;
    generation: number;
    cells: Uint8Array;
    state: number;
    brushSize: number;
    changed: boolean;
}

export interface WallPaintingOptions {
    /** Null while the board is missing or its preview has not arrived. */
    getBoard(geometry: string): PaintableBoard | null;
    /** A board was painted, rejoined, or changed by undo or redo. */
    onChange(geometry: string): void;
}

export interface WallPainting {
    readonly tool: PaintTool;
    /** Start over for a new run under `ruleName`, optionally with paintings to show. */
    reset(ruleName: string, paintings?: WallPaintings): void;
    paintings(): WallPaintings;
    /** A board's non-zero cells at any generation, with a stroke in progress included. */
    cellsAt(tiling: TopologyFilmstrip, generation: number): Readonly<SparseCells>;
    /** Whether a board only repeats itself from this generation on. */
    isSettled(geometry: string, generation: number): boolean;
    /** Start drawing; false when this board cannot be painted there. */
    beginStroke(
        geometry: string,
        generation: number,
        cellId: string,
        options: { toggle: boolean },
    ): boolean;
    extendStroke(cellId: string): void;
    endStroke(): void;
    /** Drop the stroke in progress, leaving the board as it was. */
    cancelStroke(): void;
    isStroking(): boolean;
    /** Erase every cell of a board at a generation. */
    clear(geometry: string, generation: number): void;
    /** Drop a board's painting so it shows the shared run again. */
    rejoin(geometry: string): void;
    /** Forget a board that left the wall. Earlier strokes can no longer be undone. */
    forget(geometry: string): void;
    canUndo(): boolean;
    canRedo(): boolean;
    undo(): boolean;
    redo(): boolean;
}

export function createWallPainting(options: WallPaintingOptions): WallPainting {
    const tool: PaintTool = { erase: false, brushSize: 1, state: 1 };
    let ruleName = "";
    let painted = new Map<string, BoardTimeline>();
    let grids = new WeakMap<TopologyPreview, BoardGrid | null>();
    let sharedTimelines = new WeakMap<TopologyFilmstrip, BoardTimeline>();
    let undoActions: PaintAction[] = [];
    let redoActions: PaintAction[] = [];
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

    function show(geometry: string, timeline: BoardTimeline | null): void {
        // A fresh map, so paintings handed to wall history never change.
        painted = new Map(painted);
        if (timeline) {
            painted.set(geometry, timeline);
        } else {
            painted.delete(geometry);
        }
        options.onChange(geometry);
    }

    function act(geometry: string, after: BoardTimeline | null): void {
        const before = painted.get(geometry) ?? null;
        undoActions = [...undoActions, { geometry, before, after }].slice(-MAX_UNDO);
        redoActions = [];
        show(geometry, after);
    }

    function drawAt(cellId: string, grid: BoardGrid, current: Stroke): void {
        const index = grid.indexOf(cellId);
        if (index === undefined) {
            return;
        }
        const reached = new Set([index]);
        for (let ring = 1; ring < current.brushSize; ring += 1) {
            for (const cell of [...reached]) {
                grid.neighbors[cell]?.forEach((neighbor) => reached.add(neighbor));
            }
        }
        for (const cell of reached) {
            if (current.cells[cell] !== current.state) {
                current.cells[cell] = current.state;
                current.changed = true;
            }
        }
    }

    function cancelStroke(): void {
        stroke = null;
    }

    return {
        tool,
        reset(nextRuleName, paintings = new Map()): void {
            ruleName = nextRuleName;
            painted = new Map(paintings);
            grids = new WeakMap();
            sharedTimelines = new WeakMap();
            undoActions = [];
            redoActions = [];
            stroke = null;
        },
        paintings: () => painted,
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
            stroke = {
                geometry,
                generation,
                cells: current.slice(),
                state: toggle ? (current[index] === 0 ? 1 : 0) : tool.erase ? 0 : tool.state,
                brushSize: toggle ? 1 : tool.brushSize,
                changed: false,
            };
            drawAt(cellId, grid, stroke);
            return true;
        },
        extendStroke(cellId): void {
            const board = stroke && options.getBoard(stroke.geometry);
            const grid = board && gridFor(board.preview);
            if (stroke && grid) {
                drawAt(cellId, grid, stroke);
            }
        },
        endStroke(): void {
            const finished = stroke;
            stroke = null;
            const board = finished?.changed ? options.getBoard(finished.geometry) : null;
            const timeline = board && timelineFor(board);
            if (finished && timeline) {
                act(finished.geometry, timeline.paintedAt(finished.generation, finished.cells));
            }
        },
        cancelStroke,
        isStroking: () => stroke !== null,
        clear(geometry, generation): void {
            const board = options.getBoard(geometry);
            const timeline = board && timelineFor(board);
            const cells = timeline?.cellsAt(generation);
            if (timeline && cells?.some((state) => state !== 0)) {
                act(geometry, timeline.paintedAt(generation, new Uint8Array(cells.length)));
            }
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
            show(action.geometry, action.before);
            return true;
        },
        redo(): boolean {
            const action = stroke ? undefined : redoActions.at(-1);
            if (!action) {
                return false;
            }
            redoActions = redoActions.slice(0, -1);
            undoActions = [...undoActions, action];
            show(action.geometry, action.after);
            return true;
        },
    };
}
