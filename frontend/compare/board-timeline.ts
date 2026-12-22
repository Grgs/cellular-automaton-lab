/**
 * One board's states over time, computed as they are asked for.
 *
 * A painting is an edit to a board's timeline: from the painted generation on,
 * the board runs from what was drawn; before it, the board shows what it showed
 * already. Earlier timelines stay intact, so undo only has to put one back.
 */

import { stepperFor, type StepBoard } from "../standalone/wall-engine.js";
import type { TopologyPreview } from "../types/domain.js";

export type SparseCells = Record<string, number>;

/** Cycles up to this long count as settled; longer ones are still worth watching. */
const LONGEST_SETTLED_PERIOD = 12;

/** A tiling's cells and adjacency, ready to step under one rule. */
export interface BoardGrid {
    readonly neighbors: readonly (readonly number[])[];
    /** The index of a cell id; undefined when the board has no such cell. */
    indexOf(cellId: string): number | undefined;
    fromSparse(cellsById: Readonly<SparseCells>): Uint8Array;
    toSparse(cells: Uint8Array): SparseCells;
    step(cells: Uint8Array): Uint8Array;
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
    return {
        neighbors: preview.neighbors,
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
        step: (cells) => stepper(cells, board),
    };
}

export class BoardTimeline {
    private readonly grid: BoardGrid;
    /** The generation of `frames[0]`. */
    private readonly start: number;
    /** Consecutive generations; more are stepped on demand. Never empty. */
    private readonly frames: Uint8Array[];
    /** What the board showed before `start`. */
    private readonly earlier: BoardTimeline | null;
    /** Live cells in `frames`, by the same offset; filled as they are asked for. */
    private readonly populations: number[] = [];

    private constructor(
        grid: BoardGrid,
        start: number,
        frames: Uint8Array[],
        earlier: BoardTimeline | null,
    ) {
        this.grid = grid;
        this.start = start;
        this.frames = frames;
        this.earlier = earlier;
    }

    /** The run every board shares; `frames` are the generations already known. */
    static shared(grid: BoardGrid, frames: readonly Readonly<SparseCells>[]): BoardTimeline {
        const known = frames.length > 0 ? frames : [{}];
        return new BoardTimeline(grid, 0, known.map(grid.fromSparse), null);
    }

    cellsAt(generation: number): Uint8Array {
        if (generation < this.start && this.earlier) {
            return this.earlier.cellsAt(generation);
        }
        const offset = Math.max(0, generation - this.start);
        let latest = this.frames[this.frames.length - 1] ?? new Uint8Array();
        while (this.frames.length <= offset) {
            latest = this.grid.step(latest);
            this.frames.push(latest);
        }
        return this.frames[offset] ?? latest;
    }

    /** How many cells are not dead at `generation`. */
    populationAt(generation: number): number {
        if (generation < this.start && this.earlier) {
            return this.earlier.populationAt(generation);
        }
        const offset = Math.max(0, generation - this.start);
        let count = this.populations[offset];
        if (count === undefined) {
            count = 0;
            for (const state of this.cellsAt(generation)) {
                if (state !== 0) {
                    count += 1;
                }
            }
            this.populations[offset] = count;
        }
        return count;
    }

    /** Whether the board has died out, frozen, or started repeating by `generation`. */
    isSettledAt(generation: number): boolean {
        const cells = this.cellsAt(generation);
        const oldest = Math.max(0, generation - LONGEST_SETTLED_PERIOD);
        for (let earlier = generation - 1; earlier >= oldest; earlier -= 1) {
            const before = this.cellsAt(earlier);
            if (cells.every((state, index) => state === before[index])) {
                return true;
            }
        }
        return false;
    }

    /** The same board with `cells` drawn on it at `generation`. */
    paintedAt(generation: number, cells: Uint8Array): BoardTimeline {
        // An edit at or before this one's start replaces it outright.
        const earlier = this.start >= generation && this.earlier ? this.earlier : this;
        return new BoardTimeline(this.grid, generation, [cells], earlier);
    }
}
