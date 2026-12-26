/**
 * Runs a drawing on a tiling without an edge.
 *
 * Only live cells are kept, so the work grows with the pattern and not with how
 * far it has traveled: in every rule here, a dead cell among dead ones stays dead.
 *
 * On a tiling that repeats, a cell is a number that holds its tile and its unit, so
 * a neighbor is a fixed distance away wherever the cell is. Its id is the one that a
 * larger board would give it, with units below zero to the left of the board and
 * above it. A tiling that never repeats has a source of tiles instead, which says
 * what each number stands for.
 *
 * `tests/unit/test_wall_engine_parity.py` runs this file directly in Node, so keep
 * its imports type-only.
 */

import type { PointPayload, TopologyPreview } from "../types/domain.js";
import type { BoardCopies, CellCopy } from "./wall-copies.js";
import type { StepBoard, Stepper } from "./wall-engine.js";

/** The most live cells that are stepped, about what fits on one screen. */
export const MAX_PLANE_CELLS = 10_000;
/** Units along one side of the plane, with the board's first unit in the middle. */
const SPAN = 2 ** 20;
const MIDDLE = SPAN / 2;
/** How far out a drawing may have cells; the rest is room for a run to travel. */
const FARTHEST_DRAWN = MIDDLE - 10_000;
const CELL_ID = /^(.*?)(-?\d+):(-?\d+)$/;

/** Live cells, from the lowest number up, and their states. */
export interface PlaneCells {
    readonly keys: Float64Array;
    readonly states: Uint8Array;
}

interface PlaneBasics {
    /** The cell with this id; undefined when the tiling has none. */
    keyOf(id: string): number | undefined;
    idOf(key: number): string;
    /** The board's own cell with this index. */
    keyOn(index: number): number;
    /** The cell's index when it is on the board itself. */
    indexOf(key: number): number | undefined;
    neighborsOf(key: number): readonly number[];
    /** The next generation; null when it has too many live cells to run. */
    step(cells: PlaneCells, stepper: Stepper): PlaneCells | null;
}

/** The plane of a tiling that repeats: copies of the board's cells. */
export interface RepeatingPlane extends PlaneBasics {
    /** The cell that lies this many blocks from one on the board. */
    keyAt(cell: CellCopy): number;
    /** The board's cell that this one copies, and how many blocks away it is. */
    copyOf(key: number): CellCopy;
}

/** An upright part of the plane. */
interface Frame {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/** The tiles of a tiling that never repeats, worked out wherever they are asked for. */
export interface TileSource {
    /** The numbers of the board's own cells, in its order. */
    readonly board: readonly number[];
    keyOf(id: string): number | undefined;
    /** The id on the board, or one like it that says where the tile is. */
    idOf(key: number): string;
    kindOf(key: number): string;
    centerOf(key: number): PointPayload;
    outlineOf(key: number): PointPayload[];
    /** The tiles that share an edge with this one. */
    neighborsOf(key: number): readonly number[];
    /** The tile at a point. */
    at(x: number, y: number): number;
    /** The tiles whose centers are in a frame. */
    keysIn(frame: Frame): number[];
}

/** The plane of a tiling that never repeats. */
export interface TiledPlane extends PlaneBasics {
    readonly tiles: TileSource;
}

export type WallPlane = RepeatingPlane | TiledPlane;

export function planeCells(entries: Iterable<readonly [key: number, state: number]>): PlaneCells {
    const live = [...new Map(entries)].filter(([, state]) => state !== 0).sort(([a], [b]) => a - b);
    return {
        keys: Float64Array.from(live, ([key]) => key),
        states: Uint8Array.from(live, ([, state]) => state),
    };
}

export function samePlaneCells(left: PlaneCells, right: PlaneCells): boolean {
    return (
        left === right ||
        (left.keys.length === right.keys.length &&
            left.keys.every(
                (key, at) => key === right.keys[at] && left.states[at] === right.states[at],
            ))
    );
}

/** One generation of the live cells, given what is next to a cell and its row on a board. */
function stepCells(
    live: PlaneCells,
    stepper: Stepper,
    kinds: string[],
    neighborsOf: (key: number) => readonly number[],
    rowOf: (key: number) => StepBoard["cells"][number],
): PlaneCells | null {
    // The live cells and then all that touch them, each with the live ones it
    // touches: only they matter, and neighbors are each other's neighbors.
    const slots = new Map<number, number>();
    const reached: number[] = [...live.keys];
    const near: number[][] = reached.map(() => []);
    reached.forEach((key, slot) => slots.set(key, slot));
    live.keys.forEach((key, from) => {
        for (const neighbor of neighborsOf(key)) {
            const slot = slots.get(neighbor);
            if (slot === undefined) {
                slots.set(neighbor, reached.length);
                reached.push(neighbor);
                near.push([from]);
            } else {
                near[slot]?.push(from);
            }
        }
    });
    const before = new Uint8Array(reached.length);
    before.set(live.states);
    const after = stepper(before, { kinds, cells: reached.map(rowOf), neighbors: near });
    const next: [number, number][] = [];
    after.forEach((state, slot) => {
        if (state !== 0) {
            next.push([reached[slot] ?? 0, state]);
        }
    });
    return next.length > MAX_PLANE_CELLS ? null : planeCells(next);
}

/** Null when the cells' ids do not say which unit they are in. */
export function createRepeatingPlane(
    { cells, repeats }: Pick<TopologyPreview, "cells" | "repeats">,
    copies: BoardCopies,
): RepeatingPlane | null {
    if (!repeats) {
        return null;
    }
    const { places, checkerboard } = repeats;
    const keyFor = (tile: number, x: number, y: number): number =>
        (tile * SPAN + y + MIDDLE) * SPAN + x + MIDDLE;
    const placeOf = (key: number): [tile: number, x: number, y: number] => {
        const row = Math.floor(key / SPAN);
        return [Math.floor(row / SPAN), (key % SPAN) - MIDDLE, (row % SPAN) - MIDDLE];
    };

    /** What a tile's ids start with, and its kind. */
    const prefixes: string[] = [];
    const kinds = [...new Set(cells.map(({ kind }) => kind))];
    const rows: StepBoard["cells"][number][] = [];
    const tiles = new Map<string, number>();
    const indexes = new Map<number, number>();
    for (const [index, [tile, x, y]] of places.entries()) {
        const cell = cells[index];
        const unit = `${x}:${y}`;
        if (!cell?.id.endsWith(unit)) {
            return null;
        }
        prefixes[tile] ??= cell.id.slice(0, -unit.length);
        rows[tile] ??= ["", kinds.indexOf(cell.kind)];
        indexes.set(keyFor(tile, x, y), index);
    }
    prefixes.forEach((prefix, tile) => tiles.set(prefix, tiles.get(prefix) ?? tile));

    const offsets = new Map<number, readonly number[]>();
    /** How far a cell's neighbors are from it, as a difference between numbers. */
    function offsetsOf(key: number): readonly number[] {
        const row = Math.floor(key / SPAN);
        const tile = Math.floor(row / SPAN);
        const kind = tile * 2 + (row % 2);
        let known = offsets.get(kind);
        if (!known) {
            known = copies
                .steps(tile, (row % SPAN) - MIDDLE)
                .map(([otherTile, dx, dy]) => ((otherTile - tile) * SPAN + dy) * SPAN + dx);
            offsets.set(kind, known);
        }
        return known;
    }

    const neighborsOf = (key: number): number[] => offsetsOf(key).map((offset) => key + offset);

    return {
        keyOf(id): number | undefined {
            const [, prefix = "", column, row] = CELL_ID.exec(id) ?? [];
            const x = Number(column);
            const y = Number(row);
            const first = tiles.get(prefix);
            if (first === undefined || !(Math.max(Math.abs(x), Math.abs(y)) <= FARTHEST_DRAWN)) {
                return undefined;
            }
            // Two tiles that take turns share their ids.
            return keyFor(checkerboard ? Math.abs((x + y) % 2) : first, x, y);
        },
        idOf(key): string {
            const [tile, x, y] = placeOf(key);
            return `${prefixes[tile] ?? ""}${x}:${y}`;
        },
        keyOn(index): number {
            const [tile, x, y] = places[index] ?? [0, 0, 0];
            return keyFor(tile, x, y);
        },
        keyAt({ index, columns, rows: down }): number {
            const [tile, x, y] = places[index] ?? [0, 0, 0];
            return keyFor(tile, x + columns * copies.period[0], y + down * copies.period[1]);
        },
        copyOf: (key) => copies.find(...placeOf(key)) ?? { index: -1, columns: 0, rows: 0 },
        indexOf: (key) => indexes.get(key),
        neighborsOf,
        step: (live, stepper) =>
            stepCells(
                live,
                stepper,
                kinds,
                neighborsOf,
                (key) => rows[Math.floor(key / SPAN / SPAN)] ?? ["", 0],
            ),
    };
}

/** How close two corners are when they are the same one. */
const SAME_CORNER = 1e-4;
/** Neighbors are looked up again and again, but not all of a long journey's are kept. */
const MAX_KNOWN_NEIGHBORS = 100_000;

/** Whether a point is on an outline, at a corner or along a side. */
function isOnOutline(outline: readonly PointPayload[], { x, y }: PointPayload): boolean {
    return outline.some((from, side) => {
        const to = outline[(side + 1) % outline.length] ?? from;
        const [dx, dy] = [to.x - from.x, to.y - from.y];
        const along = ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy);
        const on = Math.min(1, Math.max(0, along));
        return Math.hypot(from.x + on * dx - x, from.y + on * dy - y) < SAME_CORNER;
    });
}

/** The same answers, worked out once for each tile. */
function remembering(neighborsOf: TileSource["neighborsOf"]): TileSource["neighborsOf"] {
    const known = new Map<number, readonly number[]>();
    return (key) => {
        let neighbors = known.get(key);
        if (!neighbors) {
            neighbors = neighborsOf(key);
            if (known.size >= MAX_KNOWN_NEIGHBORS) {
                known.clear();
            }
            known.set(key, neighbors);
        }
        return neighbors;
    };
}

/** The plane of a tiling whose tiles come from a source. */
export function createTiledPlane(
    { corner_neighbors: cornersAsked, grids }: Pick<TopologyPreview, "corner_neighbors" | "grids">,
    tiles: TileSource,
): TiledPlane {
    const cornersToo = cornersAsked || grids?.corners;
    const indexes = new Map(tiles.board.map((key, index) => [key, index]));
    const kinds: string[] = [];
    const rows = new Map<string, StepBoard["cells"][number]>();
    const sharingSides = remembering(tiles.neighborsOf);

    function rowOf(key: number): StepBoard["cells"][number] {
        const kind = tiles.kindOf(key);
        let row = rows.get(kind);
        if (!row) {
            row = ["", kinds.push(kind) - 1];
            rows.set(kind, row);
        }
        return row;
    }

    /** The corners on a tile's outline: its own, and those of others along its sides. */
    function cornersOn(key: number): PointPayload[] {
        const own = tiles.outlineOf(key);
        const corners = [...own];
        for (const corner of sharingSides(key).flatMap(tiles.outlineOf)) {
            const isKnown = corners.some(
                ({ x, y }) => Math.hypot(x - corner.x, y - corner.y) < SAME_CORNER,
            );
            if (!isKnown && isOnOutline(own, corner)) {
                corners.push(corner);
            }
        }
        return corners;
    }

    /** The tiles around each corner, found by going from neighbor to neighbor. */
    function touching(key: number): number[] {
        const found = new Set<number>();
        for (const corner of cornersOn(key)) {
            const around = new Set([key]);
            for (const tile of around) {
                for (const neighbor of sharingSides(tile)) {
                    if (isOnOutline(tiles.outlineOf(neighbor), corner)) {
                        around.add(neighbor);
                        found.add(neighbor);
                    }
                }
            }
        }
        found.delete(key);
        return [...found];
    }

    const neighborsOf = cornersToo ? remembering(touching) : sharingSides;

    return {
        tiles,
        keyOf: tiles.keyOf,
        idOf: tiles.idOf,
        keyOn: (index) => tiles.board[index] ?? -1,
        indexOf: (key) => indexes.get(key),
        neighborsOf,
        step: (live, stepper) => stepCells(live, stepper, kinds, neighborsOf, rowOf),
    };
}
