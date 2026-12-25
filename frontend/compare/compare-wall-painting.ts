/**
 * Painting on the wall. Drawing on a board changes only that board, which then
 * runs on its own timeline but on the shared clock, until it rejoins the others.
 *
 * This module owns the paintings, the stroke in progress, and paint undo. The
 * filmstrip view turns pointer events into strokes and draws the result.
 */

import type { BoardCopies } from "../standalone/wall-copies.js";
import { planeCells, type PlaneCells, type WallPlane } from "../standalone/wall-plane.js";
import type { TopologyFilmstrip, TopologyPreview } from "../types/domain.js";
import { createBoardShapes, type BoardShapes } from "./board-cells.js";
import {
    BoardTimeline,
    createBoardGrid,
    frameOf,
    isOnPlane,
    runFlags,
    sparseFrom,
    type BoardEdit,
    type BoardGrid,
    type BoardRun,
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

interface StrokeBasics {
    geometry: string;
    generation: number;
    kind: PaintToolKind;
    /** Where the stroke started: a cell's index on the board, or its number on the plane. */
    start: number;
    state: number;
    brushSize: number;
}

interface BoardStroke extends StrokeBasics {
    plane: null;
    /** Set while drawing on every copy of a cell. */
    copies: BoardCopies | null;
    /** The board on screen when the stroke started. */
    shown: Uint8Array;
    /** What the stroke draws on: a line is redrawn as it stretches. */
    before: Uint8Array;
    cells: Uint8Array;
}

/** A stroke on a drawing that is on the endless tiling once, and may leave the board. */
interface PlaneStroke extends StrokeBasics {
    plane: WallPlane;
    before: ReadonlyMap<number, number>;
    cells: Map<number, number>;
    /** Whether the stroke may reach a cell: one that is on screen. */
    isInReach(cell: number): boolean;
}

type Stroke = BoardStroke | PlaneStroke;

export interface StrokeOptions {
    /** Flip the pressed cell, whatever the tools say. */
    toggle: boolean;
    /** Set where the view has no edge, for the cells on screen by their numbers on the plane. */
    onPlane?: ReadonlySet<number>;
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
    /** The same cells by where they are on the endless tiling; null when there is none. */
    planeCellsAt(tiling: TopologyFilmstrip, generation: number): PlaneCells | null;
    /** What a board runs on at a generation. */
    runAt(geometry: string, generation: number): BoardRun;
    /** What a board runs on from its latest drawing on. */
    latestRun(geometry: string): BoardRun;
    /** Whether a drawing has grown too large to go past this generation. */
    isFull(geometry: string, generation: number): boolean;
    /** A board's copies, for a kaleidoscope drawing; null when it can have none. */
    copiesOn(geometry: string): BoardCopies | null;
    /** The endless tiling a board is a part of; null wherever there are no copies. */
    planeOf(geometry: string): WallPlane | null;
    /** Whether a board only repeats itself from this generation on. */
    isSettled(geometry: string, generation: number): boolean;
    /** Start drawing; false when this board cannot be painted there. */
    beginStroke(
        geometry: string,
        generation: number,
        cellId: string,
        options: StrokeOptions,
    ): boolean;
    /**
     * `path` gives a line's or a rectangle's cells, where the view shows more than the
     * board: as numbers on the plane, or as the board's own cells for a kaleidoscope.
     */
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
        run?: BoardRun,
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

/** Grow a set of cells by its neighbors, once for each size past the first. */
function widen(
    cells: Set<number>,
    brushSize: number,
    neighborsOf: (cell: number) => readonly number[],
): void {
    for (let ring = 1; ring < brushSize; ring += 1) {
        for (const cell of [...cells]) {
            neighborsOf(cell).forEach((neighbor) => cells.add(neighbor));
        }
    }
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
        current: BoardStroke,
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
        current: BoardStroke,
        preview: TopologyPreview,
        path?: readonly number[],
    ): void {
        if (current.kind === "line" || current.kind === "rectangle") {
            current.cells = current.before.slice();
        }
        const { copies } = current;
        const neighbors = copies?.neighbors ?? grid.neighbors;
        const reached = new Set(covered(index, current, preview, path));
        widen(reached, current.brushSize, (cell) => neighbors[cell] ?? []);
        for (const cell of reached) {
            for (const copy of copies?.of(cell) ?? [cell]) {
                current.cells[copy] = current.state;
            }
        }
    }

    /** The cells joined to the first one that share its state, as far as the stroke reaches. */
    function planeRegion({ plane, before, start, isInReach }: PlaneStroke): Set<number> {
        const found = new Set([start]);
        for (const cell of found) {
            for (const neighbor of plane.neighborsOf(cell)) {
                if (
                    (before.get(neighbor) ?? 0) === (before.get(start) ?? 0) &&
                    isInReach(neighbor)
                ) {
                    found.add(neighbor);
                }
            }
        }
        return found;
    }

    function drawOnPlane(
        cell: number,
        current: PlaneStroke,
        preview: TopologyPreview,
        path?: readonly number[],
    ): void {
        const { kind, plane, start } = current;
        let reached = new Set([cell]);
        if (kind === "fill") {
            reached = planeRegion(current);
        } else if (kind === "line" || kind === "rectangle") {
            current.cells = new Map(current.before);
            // Without a path, the stroke is on the board.
            const from = plane.indexOf(start) ?? -1;
            const to = plane.indexOf(cell) ?? -1;
            const onBoard = (index: number): number => plane.keyAt({ index, columns: 0, rows: 0 });
            reached = new Set(path ?? shapesFor(preview)[kind](from, to).map(onBoard));
        }
        widen(reached, current.brushSize, (key) =>
            plane.neighborsOf(key).filter(current.isInReach),
        );
        reached.forEach((key) => current.cells.set(key, current.state));
    }

    function planeOf(geometry: string): WallPlane | null {
        const board = options.getBoard(geometry);
        return (board && gridFor(board.preview)?.plane()) ?? null;
    }

    function copiesOn(geometry: string): BoardCopies | null {
        const board = options.getBoard(geometry);
        return (board && gridFor(board.preview)?.copies()) ?? null;
    }

    /** The stroke in progress when it is on this board at this generation. */
    function strokeOn(geometry: string, generation: number): Stroke | null {
        return stroke?.geometry === geometry && stroke.generation === generation ? stroke : null;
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
            const drawing = strokeOn(geometry, generation);
            if (known && !drawing && !painted.has(geometry)) {
                return known;
            }
            const board = options.getBoard(geometry);
            const grid = board && gridFor(board.preview);
            if (!grid) {
                return known ?? {};
            }
            if (drawing) {
                return drawing.plane
                    ? sparseFrom(drawing.plane, planeCells(drawing.cells))
                    : grid.toSparse(drawing.cells);
            }
            return timelineFor(board)?.sparseAt(generation) ?? {};
        },
        planeCellsAt({ geometry }, generation): PlaneCells | null {
            const drawing = strokeOn(geometry, generation);
            if (drawing?.plane) {
                return planeCells(drawing.cells);
            }
            const board = options.getBoard(geometry);
            return (board && timelineFor(board)?.planeAt(generation)) ?? null;
        },
        populationAt(tiling, generation, within): number {
            const { geometry, frames } = tiling;
            const known = frames[generation];
            if (strokeOn(geometry, generation) || (known && !painted.has(geometry))) {
                const ids = Object.keys(this.cellsAt(tiling, generation));
                return within ? ids.filter((id) => within.has(id)).length : ids.length;
            }
            const board = options.getBoard(geometry);
            return (board && timelineFor(board)?.populationAt(generation, within)) ?? 0;
        },
        runAt: (geometry, generation) => painted.get(geometry)?.runAt(generation) ?? "board",
        latestRun: (geometry) => painted.get(geometry)?.latestRun() ?? "board",
        isFull: (geometry, generation) => painted.get(geometry)?.isFullAt(generation) ?? false,
        copiesOn,
        planeOf,
        isSettled(geometry, generation): boolean {
            const board = options.getBoard(geometry);
            // A board that cannot be stepped never changes.
            return (board && timelineFor(board)?.isSettledAt(generation)) ?? true;
        },
        beginStroke(geometry, generation, cellId, { toggle, onPlane }): boolean {
            const board = options.getBoard(geometry);
            const grid = board && gridFor(board.preview);
            const timeline = board && timelineFor(board);
            if (!grid || !timeline) {
                return false;
            }
            // The gallery shows no tools, so there a press always flips the cell.
            const kind = toggle ? "pen" : tool.kind;
            const stateOn = (state: number | undefined): number =>
                kind === "eraser" || (toggle && state) ? 0 : toggle ? 1 : tool.state;
            // A filled area ends where its cells do.
            const brushSize = toggle || kind === "fill" ? 1 : tool.brushSize;
            const copies = !toggle && tool.kaleidoscope ? grid.copies() : null;
            // A drawing without an edge stays one when it is drawn on, on the board too.
            const isAlone = onPlane !== undefined || timeline.runAt(generation) === "endless";
            const plane = isAlone && !copies ? grid.plane() : null;
            const live = plane && timeline.planeAt(generation);
            const key = plane?.keyOf(cellId);
            if (plane && live && key !== undefined) {
                const before = new Map([...live.keys].map((cell, at) => [cell, live.states[at]!]));
                stroke = {
                    geometry,
                    generation,
                    kind,
                    plane,
                    start: key,
                    before,
                    cells: new Map(before),
                    state: stateOn(before.get(key)),
                    brushSize,
                    isInReach: (cell) =>
                        onPlane ? onPlane.has(cell) : plane.indexOf(cell) !== undefined,
                };
                drawOnPlane(key, stroke, board.preview);
                return true;
            }
            const index = grid.indexOf(cellId);
            const current = timeline.cellsAt(generation);
            if (index === undefined) {
                return false;
            }
            const isRepeating = copies?.isRepeating(current) ?? false;
            // On cells that do not repeat, a kaleidoscope starts from a clear board,
            // but there is nothing to erase from one.
            const before = copies && !isRepeating && kind !== "eraser" ? empty(current) : current;
            stroke = {
                geometry,
                generation,
                kind,
                plane: null,
                copies: isRepeating || before !== current ? copies : null,
                shown: current,
                start: index,
                before,
                cells: before.slice(),
                state: stateOn(current[index]),
                brushSize,
            };
            drawTo(index, grid, stroke, board.preview);
            return true;
        },
        extendStroke(cellId, path): void {
            const board = stroke && options.getBoard(stroke.geometry);
            const grid = board && gridFor(board.preview);
            if (!stroke || !grid || stroke.kind === "fill") {
                return;
            }
            const cell = stroke.plane ? stroke.plane.keyOf(cellId) : grid.indexOf(cellId);
            if (cell === undefined) {
                return;
            }
            if (stroke.plane) {
                drawOnPlane(cell, stroke, board.preview, path);
            } else {
                drawTo(cell, grid, stroke, board.preview, path);
            }
        },
        endStroke(): void {
            const finished = stroke;
            stroke = null;
            const board = finished && options.getBoard(finished.geometry);
            const timeline = board && timelineFor(board);
            if (!finished || !timeline) {
                return;
            }
            const { geometry, generation } = finished;
            if (finished.plane) {
                const { cells, before } = finished;
                if ([...cells].some(([cell, state]) => state !== (before.get(cell) ?? 0))) {
                    act(geometry, timeline.paintedAt(generation, planeCells(cells), "endless"));
                }
            } else {
                const { cells, shown, copies } = finished;
                if (cells.some((state, cell) => state !== shown[cell])) {
                    const run = copies ? "kaleidoscope" : "board";
                    act(geometry, timeline.paintedAt(generation, cells, run));
                }
            }
        },
        cancelStroke,
        isStroking: () => stroke !== null,
        draw(geometry, generation, sparse, run = "board"): boolean {
            const board = options.getBoard(geometry);
            const timeline = board && timelineFor(board);
            const grid = board && gridFor(board.preview);
            if (!timeline || !grid) {
                return false;
            }
            const cells = frameOf(grid, sparse, runFlags(run));
            const copies = run === "kaleidoscope" ? grid.copies() : null;
            if (copies && !isOnPlane(cells)) {
                for (const [cell, state] of [...cells.entries()].filter(([, state]) => state)) {
                    copies.of(cell).forEach((copy) => (cells[copy] = state));
                }
            }
            const after = timeline.paintedAt(generation, cells, run);
            const runsAlike =
                timeline.runAt(generation) === after.latestRun() ||
                after.populationAt(generation) === 0;
            if (runsAlike && after.showsSameAt(generation, timeline)) {
                return false;
            }
            act(geometry, after);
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
