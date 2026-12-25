/**
 * One board's states over time, computed as they are asked for.
 *
 * A painting is an edit to a board's timeline: from the painted generation on,
 * the board runs from what was drawn; before it, the board shows what it showed
 * already. Earlier timelines stay intact, so undo only has to put one back.
 */

import { createBoardCopies, type BoardCopies } from "../standalone/wall-copies.js";
import { isSameEverywhere, stepperFor, type StepBoard } from "../standalone/wall-engine.js";
import {
    planeCells,
    samePlaneCells,
    type PlaneCells,
    type WallPlane,
} from "../standalone/wall-plane.js";
import type { TopologyPreview } from "../types/domain.js";
import { createPlane } from "./board-plane.js";

export type SparseCells = Record<string, number>;

/**
 * What a drawing runs on: the board, with its rim; or the endless tiling, where it
 * is either repeated as a kaleidoscope or there once, with cells that may lie off
 * the board.
 */
export type BoardRun = "board" | "kaleidoscope" | "endless";

/** How links, files, and saved walls record what a drawing runs on. */
export interface RunFlags {
    readonly kaleidoscope?: true;
    readonly endless?: true;
}

export function runOf({ kaleidoscope, endless }: RunFlags): BoardRun {
    return kaleidoscope ? "kaleidoscope" : endless ? "endless" : "board";
}

export function runFlags(run: BoardRun): RunFlags {
    return run === "board" ? {} : { [run]: true };
}

/** What a board showed from a generation on: its first cells, or a drawing. */
export interface BoardEdit extends RunFlags {
    readonly generation: number;
    readonly cells: Readonly<SparseCells>;
}

/** Cycles up to this long count as settled; longer ones are still worth watching. */
const LONGEST_SETTLED_PERIOD = 12;

/** A tiling's cells and adjacency, ready to step under one rule. */
export interface BoardGrid {
    readonly neighbors: readonly (readonly number[])[];
    /** The index of a cell id; undefined when the board has no such cell. */
    indexOf(cellId: string): number | undefined;
    fromSparse(cellsById: Readonly<SparseCells>): Uint8Array;
    toSparse(cells: Uint8Array): SparseCells;
    /** The indexes of these cells; pass the same set again to reuse them. */
    indexesOf(cellIds: ReadonlySet<string>): readonly number[];
    /** Null where a cell has no copies that run alike: the tiling or the rule rules them out. */
    copies(): BoardCopies | null;
    /** The endless tiling the board is a part of; null where only the board is known. */
    plane(): WallPlane | null;
    /** The next generation, of the board or of the endless pattern it is a part of. */
    step(cells: Uint8Array, isKaleidoscope?: boolean): Uint8Array;
    /** The next generation of a drawing on the plane; null when it is too large to run. */
    stepPlane(cells: PlaneCells): PlaneCells | null;
}

/** Null when the browser cannot run this rule. */
export function createBoardGrid(preview: TopologyPreview, ruleName: string): BoardGrid | null {
    const stepper = stepperFor(ruleName);
    if (!stepper) {
        return null;
    }
    const ids = preview.cells.map(({ id }) => id);
    const indexes = new Map(ids.map((id, index) => [id, index]));
    const kinds = [...new Set(preview.cells.map(({ kind }) => kind))];
    const board: StepBoard = {
        kinds,
        // Centers for the rules that read directions from the middle of the board.
        cells: preview.cells.map(({ id, kind, center }) => [
            id,
            kinds.indexOf(kind),
            center.x,
            center.y,
        ]),
        neighbors: preview.neighbors,
    };
    let copies: BoardCopies | null | undefined;
    const copiesOnce = (): BoardCopies | null => {
        if (copies === undefined) {
            copies = isSameEverywhere(ruleName) ? createBoardCopies(preview) : null;
        }
        return copies;
    };
    let plane: WallPlane | null | undefined;
    const planeOnce = (): WallPlane | null => {
        if (plane === undefined) {
            plane = isSameEverywhere(ruleName) ? createPlane(preview, copiesOnce()) : null;
        }
        return plane;
    };
    let endless: StepBoard | null = null;
    const endlessBoard = (): StepBoard =>
        (endless ??= {
            ...board,
            neighbors: (copiesOnce()?.neighbors ?? board.neighbors).map((row) => [...row]),
        });
    const indexesBySet = new WeakMap<ReadonlySet<string>, readonly number[]>();
    return {
        neighbors: preview.neighbors,
        indexesOf(cellIds): readonly number[] {
            let found = indexesBySet.get(cellIds);
            if (!found) {
                found = ids.flatMap((id, index) => (cellIds.has(id) ? [index] : []));
                indexesBySet.set(cellIds, found);
            }
            return found;
        },
        indexOf: (cellId) => indexes.get(cellId),
        fromSparse(cellsById): Uint8Array {
            const cells = new Uint8Array(ids.length);
            for (const [id, state] of Object.entries(cellsById)) {
                const index = indexes.get(id);
                if (index !== undefined) {
                    cells[index] = state;
                }
            }
            return cells;
        },
        toSparse(cells): SparseCells {
            const sparse: SparseCells = {};
            cells.forEach((state, index) => {
                const id = ids[index];
                if (state !== 0 && id !== undefined) {
                    sparse[id] = state;
                }
            });
            return sparse;
        },
        copies: copiesOnce,
        plane: planeOnce,
        step: (cells, isKaleidoscope) => stepper(cells, isKaleidoscope ? endlessBoard() : board),
        stepPlane: (cells) => planeOnce()?.step(cells, stepper) ?? null,
    };
}

/** One generation: a state for every cell of the board, or the live cells of the plane. */
export type Frame = Uint8Array | PlaneCells;

export function isOnPlane(frame: Frame): frame is PlaneCells {
    return "states" in frame;
}

function sameFrames(left: Frame, right: Frame): boolean {
    if (isOnPlane(left) || isOnPlane(right)) {
        return isOnPlane(left) && isOnPlane(right) && samePlaneCells(left, right);
    }
    return left.every((state, index) => state === right[index]);
}

export class BoardTimeline {
    private readonly grid: BoardGrid;
    /** The generation of `frames[0]`. */
    private readonly start: number;
    /** Consecutive generations; more are stepped on demand. Never empty. */
    private readonly frames: Frame[];
    /** What the board showed before `start`. */
    private readonly earlier: BoardTimeline | null;
    /** What `frames` run on; only on the board does its rim have an effect. */
    private readonly run: BoardRun;
    /** Set once the drawing has grown too large to step any further. */
    private isFull = false;
    /**
     * Live cells in `frames`, by the same offset; filled as they are asked for.
     * One list per set of cells counted, and one under the timeline for all of them.
     */
    private readonly populations = new WeakMap<object, number[]>();

    private constructor(
        grid: BoardGrid,
        start: number,
        frames: Frame[],
        earlier: BoardTimeline | null,
        run: BoardRun = "board",
    ) {
        this.grid = grid;
        this.start = start;
        this.frames = frames;
        this.earlier = earlier;
        const isPossible =
            run === "kaleidoscope"
                ? frames.every(
                      (cells) => !isOnPlane(cells) && grid.copies()?.isRepeating(cells) === true,
                  )
                : run === "board" || frames.every(isOnPlane);
        this.run = isPossible ? run : "board";
    }

    /** The run every board shares; `frames` are the generations already known. */
    static shared(grid: BoardGrid, frames: readonly Readonly<SparseCells>[]): BoardTimeline {
        const known = frames.length > 0 ? frames : [{}];
        return new BoardTimeline(grid, 0, known.map(grid.fromSparse), null);
    }

    /** The timeline that `edits()` described: the board's first cells, then each drawing. */
    static fromEdits(grid: BoardGrid, [first, ...drawings]: readonly BoardEdit[]): BoardTimeline {
        const { cells = {}, ...flags } = first ?? {};
        const start = new BoardTimeline(grid, 0, [frameOf(grid, cells, flags)], null, runOf(flags));
        return drawings.reduce<BoardTimeline>(
            (timeline, { generation, cells: drawn, ...drawnFlags }) =>
                timeline.paintedAt(generation, frameOf(grid, drawn, drawnFlags), runOf(drawnFlags)),
            start,
        );
    }

    /** All it takes to rebuild this timeline, oldest first. */
    edits(): BoardEdit[] {
        return [
            ...(this.earlier?.edits() ?? []),
            {
                generation: this.start,
                cells: this.sparseAt(this.start),
                ...runFlags(this.run),
            },
        ];
    }

    /** The board's cells; a drawing on the plane may have more. */
    cellsAt(generation: number): Uint8Array {
        const frame = this.frameAt(generation);
        if (!isOnPlane(frame)) {
            return frame;
        }
        const cells = this.grid.fromSparse({});
        const plane = this.grid.plane();
        frame.keys.forEach((key, at) => {
            const index = plane?.indexOf(key);
            if (index !== undefined) {
                cells[index] = frame.states[at] ?? 0;
            }
        });
        return cells;
    }

    /** The live cells by where they are on the plane; null when the tiling has none. */
    planeAt(generation: number): PlaneCells | null {
        const frame = this.frameAt(generation);
        const plane = this.grid.plane();
        if (isOnPlane(frame) || !plane) {
            return isOnPlane(frame) ? frame : null;
        }
        const live: [number, number][] = [];
        frame.forEach((state, index) => {
            if (state !== 0) {
                live.push([plane.keyOn(index), state]);
            }
        });
        return planeCells(live);
    }

    /** All live cells by their ids, those off the board included. */
    sparseAt(generation: number): SparseCells {
        const frame = this.frameAt(generation);
        return isOnPlane(frame) ? sparseFrom(this.grid.plane(), frame) : this.grid.toSparse(frame);
    }

    private frameAt(generation: number): Frame {
        if (generation < this.start && this.earlier) {
            return this.earlier.frameAt(generation);
        }
        const offset = Math.max(0, generation - this.start);
        let latest = this.frames[this.frames.length - 1] ?? new Uint8Array();
        while (this.frames.length <= offset && !this.isFull) {
            const next = isOnPlane(latest)
                ? this.grid.stepPlane(latest)
                : this.grid.step(latest, this.run === "kaleidoscope");
            if (next) {
                latest = next;
                this.frames.push(next);
            } else {
                this.isFull = true;
            }
        }
        return this.frames[offset] ?? latest;
    }

    /** What the board runs on at `generation`. */
    runAt(generation: number): BoardRun {
        return generation < this.start && this.earlier ? this.earlier.runAt(generation) : this.run;
    }

    /** What the latest drawing runs on, and so everything after it. */
    latestRun(): BoardRun {
        return this.run;
    }

    /** Whether the drawing cannot go past `generation`, because it has grown too large. */
    isFullAt(generation: number): boolean {
        this.frameAt(generation + 1);
        return this.isFull && generation - this.start >= this.frames.length - 1;
    }

    /** How many cells, or how many of those in `within`, are not dead at `generation`. */
    populationAt(generation: number, within?: ReadonlySet<string>): number {
        if (generation < this.start && this.earlier) {
            return this.earlier.populationAt(generation, within);
        }
        const offset = Math.max(0, generation - this.start);
        const counts = this.populations.get(within ?? this) ?? [];
        this.populations.set(within ?? this, counts);
        const known = counts[offset];
        if (known !== undefined) {
            return known;
        }
        const frame = this.frameAt(generation);
        if (!within && isOnPlane(frame)) {
            counts[offset] = frame.keys.length;
            return frame.keys.length;
        }
        const cells = this.cellsAt(generation);
        const states = within ? this.grid.indexesOf(within).map((index) => cells[index]) : cells;
        let count = 0;
        for (const state of states) {
            if (state) {
                count += 1;
            }
        }
        counts[offset] = count;
        return count;
    }

    /** Whether another timeline of this board has the same live cells at `generation`. */
    showsSameAt(generation: number, other: BoardTimeline): boolean {
        const [own, others] = [this.frameAt(generation), other.frameAt(generation)];
        if (isOnPlane(own) === isOnPlane(others)) {
            return sameFrames(own, others);
        }
        const [left, right] = [this.planeAt(generation), other.planeAt(generation)];
        return left !== null && right !== null && samePlaneCells(left, right);
    }

    /** Whether the board has died out, frozen, or started repeating by `generation`. */
    isSettledAt(generation: number): boolean {
        const frame = this.frameAt(generation);
        const oldest = Math.max(0, generation - LONGEST_SETTLED_PERIOD);
        for (let earlier = generation - 1; earlier >= oldest; earlier -= 1) {
            if (sameFrames(frame, this.frameAt(earlier))) {
                return true;
            }
        }
        return false;
    }

    /** The same board with `cells` drawn on it at `generation`. */
    paintedAt(generation: number, cells: Frame, run: BoardRun = "board"): BoardTimeline {
        // An edit at or before this one's start replaces it outright.
        const earlier = this.start >= generation && this.earlier ? this.earlier : this;
        return new BoardTimeline(this.grid, generation, [cells], earlier, run);
    }
}

/** The live cells of a plane by their ids. */
export function sparseFrom(plane: WallPlane | null, { keys, states }: PlaneCells): SparseCells {
    const sparse: SparseCells = {};
    if (plane) {
        keys.forEach((key, at) => (sparse[plane.idOf(key)] = states[at] ?? 0));
    }
    return sparse;
}

/** Cells given by their ids, as what they run on takes them. */
export function frameOf(grid: BoardGrid, cells: Readonly<SparseCells>, flags: RunFlags): Frame {
    const plane = runOf(flags) === "endless" ? grid.plane() : null;
    return plane
        ? planeCells(
              Object.entries(cells).flatMap(([id, state]) => {
                  const key = plane.keyOf(id);
                  return key === undefined ? [] : [[key, state] as const];
              }),
          )
        : grid.fromSparse(cells);
}
