/**
 * One tiling's card in the atlas: the wall's own board, run ahead for a fixed
 * number of generations, kept as the cells in view and what became of the seed.
 */

import type { PointPayload, TopologyPreview } from "../types/domain.js";
import { createCellFinder } from "./board-cells.js";
import { createBoardGrid, type SparseCells } from "./board-timeline.js";
import { createBoardWindow, type WindowFrame } from "./board-window.js";
import { kindFills } from "./compare-thumbnail.js";

/** How far each card runs. */
export const ATLAS_GENERATIONS = 60;
/** About as many cells as a wall board shows across its shorter side, squared. */
const CELLS_IN_VIEW = 580;
/** A longer cycle is still worth watching; mirrors the wall. */
const LONGEST_SETTLED_PERIOD = 12;
/** How long a view stays empty before its pattern counts as gone. */
const GONE_GENERATIONS = 8;

export type AtlasFate =
    /** Still doing something new at the last generation. */
    | { kind: "changing" }
    /** Alive, but nothing of it is in view from this generation on. */
    | { kind: "left"; generation: number }
    /** Repeats from this generation on; a period of 1 is frozen. */
    | { kind: "settled"; generation: number; period: number }
    | { kind: "extinct"; generation: number };

export interface AtlasCell {
    vertices: readonly PointPayload[];
    /** The color of the empty cell. */
    fill: string;
}

export interface AtlasBoard {
    fate: AtlasFate;
    /** Whether the pattern got to the board's edge first, where a larger board could differ. */
    metEdge: boolean;
    frame: WindowFrame;
    /** Whether the board is a disk with nothing around it. */
    disk: boolean;
    /** The cells in view. */
    cells: readonly AtlasCell[];
    /** The states of the cells in view, in the same order. */
    statesAt(generation: number): Uint8Array;
}

/** The cells with nothing beside at least one of their edges. */
function edgeCells(cells: TopologyPreview["cells"]): ReadonlySet<number> {
    const finder = createCellFinder(cells);
    const reach = finder.cellWidth * 0.05;
    const found = new Set<number>();
    cells.forEach(({ vertices }, index) => {
        const isOpen = vertices.some((from, at) => {
            const to = vertices[(at + 1) % vertices.length] ?? from;
            const length = Math.hypot(to.x - from.x, to.y - from.y);
            if (length === 0) {
                return false;
            }
            const x = (from.x + to.x) / 2;
            const y = (from.y + to.y) / 2;
            // Less beside the short sides of small cells, so as not to look past a neighbor.
            const step = Math.min(reach, length / 8);
            const dx = ((to.y - from.y) / length) * step;
            const dy = ((from.x - to.x) / length) * step;
            return finder.at(x + dx, y + dy) < 0 || finder.at(x - dx, y - dy) < 0;
        });
        if (isOpen) {
            found.add(index);
        }
    });
    return found;
}

function isInside({ x, y }: PointPayload, frame: WindowFrame): boolean {
    return x > frame.x && x < frame.x + frame.width && y > frame.y && y < frame.y + frame.height;
}

/** Null when the browser cannot run this rule. */
export function runAtlasBoard(
    preview: TopologyPreview,
    seed: Readonly<SparseCells>,
    ruleName: string,
): AtlasBoard | null {
    const grid = createBoardGrid(preview, ruleName);
    if (!grid) {
        return null;
    }
    const frame = createBoardWindow(preview).frame(1, 1, CELLS_IN_VIEW);
    const inView = preview.cells.flatMap(({ center }, index) =>
        isInside(center, frame) ? [index] : [],
    );
    const edge = edgeCells(preview.cells);

    const recent: Uint8Array[] = [];
    const frames: Uint8Array[] = [];
    let cells = grid.fromSparse(seed);
    let edgeMetAt = Infinity;
    /** Where the run starts repeating, and how often. */
    let cycle: { start: number; period: number } | null = null;
    let extinctAt: number | null = null;
    for (let generation = 0; generation <= ATLAS_GENERATIONS; generation += 1) {
        const repeatOf = recent.findIndex((earlier) =>
            cells.every((state, index) => state === earlier[index]),
        );
        if (repeatOf >= 0) {
            const period = recent.length - repeatOf;
            cycle = { start: generation - period, period };
            break;
        }
        if (extinctAt === null && cells.every((state) => state === 0)) {
            extinctAt = generation;
        }
        if (
            edgeMetAt === Infinity &&
            cells.some((state, index) => state !== 0 && edge.has(index))
        ) {
            edgeMetAt = generation;
        }
        frames.push(Uint8Array.from(inView, (index) => cells[index] ?? 0));
        recent.push(cells);
        if (recent.length > LONGEST_SETTLED_PERIOD) {
            recent.shift();
        }
        cells = grid.step(cells);
    }

    function statesAt(generation: number): Uint8Array {
        const at =
            cycle && generation >= cycle.start
                ? cycle.start + ((generation - cycle.start) % cycle.period)
                : Math.min(generation, frames.length - 1);
        return frames[at] ?? new Uint8Array(inView.length);
    }

    const isEmpty = (generation: number): boolean =>
        statesAt(generation).every((state) => state === 0);

    /** The first generation from which the view stays empty while the pattern lives on. */
    function leftAt(): number | null {
        const last = extinctAt === null ? (cycle?.start ?? ATLAS_GENERATIONS) : extinctAt - 1;
        for (let generation = 0; generation <= last; generation += 1) {
            let quiet = 0;
            while (quiet < GONE_GENERATIONS && isEmpty(generation + quiet)) {
                quiet += 1;
            }
            if (quiet === GONE_GENERATIONS) {
                return generation;
            }
        }
        return null;
    }

    function fateOf(): AtlasFate {
        const left = leftAt();
        if (left !== null) {
            return { kind: "left", generation: left };
        }
        if (extinctAt !== null) {
            return { kind: "extinct", generation: extinctAt };
        }
        return cycle
            ? { kind: "settled", generation: cycle.start, period: cycle.period }
            : { kind: "changing" };
    }

    const fate = fateOf();
    const fills = kindFills(preview.cells);
    return {
        fate,
        metEdge:
            (fate.kind === "extinct" || fate.kind === "settled") && edgeMetAt <= fate.generation,
        frame,
        disk: preview.disk === true,
        cells: inView.flatMap((index) => {
            const cell = preview.cells[index];
            return cell ? [{ vertices: cell.vertices, fill: fills.get(cell.kind) ?? "" }] : [];
        }),
        statesAt,
    };
}
