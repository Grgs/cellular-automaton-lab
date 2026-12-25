/**
 * One board's states over time, computed as they are asked for.
 *
 * A painting is an edit to a board's timeline: from the painted generation on,
 * the board runs from what was drawn; before it, the board shows what it showed
 * already. Earlier timelines stay intact, so undo only has to put one back.
 */

import { createBoardCopies, type BoardCopies } from "../standalone/wall-copies.js";
import { isSameEverywhere, stepperFor, type StepBoard } from "../standalone/wall-engine.js";
import type { TopologyPreview } from "../types/domain.js";

export type SparseCells = Record<string, number>;

/** What a board showed from a generation on: its first cells, or a drawing. */
export interface BoardEdit {
    readonly generation: number;
    readonly cells: Readonly<SparseCells>;
    /** Present when the cells repeat and run as on the endless tiling. */
    readonly kaleidoscope?: true;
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
    /** The next generation, of the board or of the endless pattern it is a part of. */
    step(cells: Uint8Array, isKaleidoscope?: boolean): Uint8Array;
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
        step: (cells, isKaleidoscope) => stepper(cells, isKaleidoscope ? endlessBoard() : board),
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
    /** Whether `frames` are a part of an endless pattern, so that the rim has no effect. */
    private readonly isKaleidoscope: boolean;
    /**
     * Live cells in `frames`, by the same offset; filled as they are asked for.
     * One list per set of cells counted, and one under the timeline for all of them.
     */
    private readonly populations = new WeakMap<object, number[]>();

    private constructor(
        grid: BoardGrid,
        start: number,
        frames: Uint8Array[],
        earlier: BoardTimeline | null,
        isKaleidoscope = false,
    ) {
        this.grid = grid;
        this.start = start;
        this.frames = frames;
        this.earlier = earlier;
        this.isKaleidoscope =
            isKaleidoscope && frames.every((cells) => grid.copies()?.isRepeating(cells) === true);
    }

    /** The run every board shares; `frames` are the generations already known. */
    static shared(
        grid: BoardGrid,
        frames: readonly Readonly<SparseCells>[],
        isKaleidoscope = false,
    ): BoardTimeline {
        const known = frames.length > 0 ? frames : [{}];
        return new BoardTimeline(grid, 0, known.map(grid.fromSparse), null, isKaleidoscope);
    }

    /** The timeline that `edits()` described: the board's first cells, then each drawing. */
    static fromEdits(grid: BoardGrid, [first, ...drawings]: readonly BoardEdit[]): BoardTimeline {
        return drawings.reduce<BoardTimeline>(
            (timeline, { generation, cells, kaleidoscope }) =>
                timeline.paintedAt(generation, grid.fromSparse(cells), kaleidoscope),
            BoardTimeline.shared(grid, first ? [first.cells] : [], first?.kaleidoscope),
        );
    }

    /** All it takes to rebuild this timeline, oldest first. */
    edits(): BoardEdit[] {
        return [
            ...(this.earlier?.edits() ?? []),
            {
                generation: this.start,
                cells: this.grid.toSparse(this.cellsAt(this.start)),
                ...(this.isKaleidoscope ? { kaleidoscope: true as const } : {}),
            },
        ];
    }

    cellsAt(generation: number): Uint8Array {
        if (generation < this.start && this.earlier) {
            return this.earlier.cellsAt(generation);
        }
        const offset = Math.max(0, generation - this.start);
        let latest = this.frames[this.frames.length - 1] ?? new Uint8Array();
        while (this.frames.length <= offset) {
            latest = this.grid.step(latest, this.isKaleidoscope);
            this.frames.push(latest);
        }
        return this.frames[offset] ?? latest;
    }

    /** Whether the board shows a kaleidoscope drawing at `generation`. */
    isKaleidoscopeAt(generation: number): boolean {
        return generation < this.start && this.earlier
            ? this.earlier.isKaleidoscopeAt(generation)
            : this.isKaleidoscope;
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
    paintedAt(generation: number, cells: Uint8Array, isKaleidoscope = false): BoardTimeline {
        // An edit at or before this one's start replaces it outright.
        const earlier = this.start >= generation && this.earlier ? this.earlier : this;
        return new BoardTimeline(this.grid, generation, [cells], earlier, isKaleidoscope);
    }
}
