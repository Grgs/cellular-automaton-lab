/**
 * Fits a pattern from a link, a file, or the clipboard onto a board of the wall:
 * the board's size, and the seed that puts the pattern's cells there.
 */

import type { SimulationBackend } from "../types/backend.js";
import { createBoardCopies } from "../standalone/wall-copies.js";
import { createWallPlane } from "../standalone/wall-plane.js";
import type { BoardSize, ParsedPattern, PatternPayload, TopologySpec } from "../types/domain.js";
import { runFlags, runOf, type BoardRun, type SparseCells } from "./board-timeline.js";
import { reconstructSeedBits } from "./compare-seed-bits.js";

/** The most cells a board can have, and the sizes it can take; mirrors Python's limits. */
const MAX_BOARD_CELLS = 10000;
const SMALLEST_SIDE = 3;
const LARGEST_SIDE = 250;
/** A grid tiling's cell ids end in the unit they belong to. */
const CELL_ID = /^(.*):(-?\d+):(-?\d+)$/;

export class OpenPatternError extends Error {}

export interface OpenedPattern {
    rule: string;
    topologySpec: TopologySpec;
    cellsById: Readonly<SparseCells>;
    cornerNeighbors?: true;
    kaleidoscope?: true;
    endless?: true;
}

export interface FittedPattern {
    size: BoardSize;
    cells: SparseCells;
    seed: string;
    /** What the pattern runs on there. */
    run: BoardRun;
    /** The board was too large to show, so this one only surrounds the pattern. */
    isCropped: boolean;
    /** Cells the pattern names that this tiling does not have. */
    missing: number;
}

export function openedPattern(pattern: PatternPayload | ParsedPattern): OpenedPattern {
    return "topologySpec" in pattern
        ? pattern
        : {
              rule: pattern.rule,
              topologySpec: pattern.topology_spec,
              cellsById: pattern.cells_by_id,
              ...(pattern.corner_neighbors ? { cornerNeighbors: true } : {}),
              ...runFlags(runOf(pattern)),
          };
}

interface Side {
    length: number;
    /** The first and last units the pattern uses. */
    from: number;
    to: number;
}

/** Where a side of `length` units starts so that the pattern is in its middle. */
function cropStart(side: Side, length: number): number {
    const centered = Math.round((side.from + side.to + 1 - length) / 2);
    const start = Math.min(Math.max(centered, 0), side.length - length);
    // Every grid tiling repeats after two units, whatever its row offset.
    const even = start - (start % 2);
    return even + length <= side.to ? even + 2 : even;
}

/** The largest board of at most `units` units, in proportion where the pattern allows it. */
function cropLengths(across: Side, down: Side, units: number): [number, number] | null {
    // One more unit on each side, and one for starting on an even unit.
    const needed = (side: Side): number => Math.min(side.length, side.to - side.from + 4);
    const limit = (side: Side): number => Math.min(side.length, LARGEST_SIDE);
    const scale = Math.min(1, Math.sqrt(units / (across.length * down.length)));
    let width = Math.max(
        needed(across),
        Math.min(limit(across), Math.floor(across.length * scale)),
    );
    const height = Math.max(
        needed(down),
        Math.min(limit(down), Math.floor(down.length * scale), Math.floor(units / width)),
    );
    width = Math.max(needed(across), Math.min(width, Math.floor(units / height)));
    const fits = width * height <= units && width <= LARGEST_SIDE && height <= LARGEST_SIDE;
    return fits ? [width, height] : null;
}

function crop(
    cells: Readonly<SparseCells>,
    { width, height }: TopologySpec,
    units: number,
): { size: BoardSize; cells: SparseCells } {
    const placed = Object.entries(cells).flatMap(([id, state]) => {
        const [, kind, x, y] = CELL_ID.exec(id) ?? [];
        return kind === undefined ? [] : [{ kind, x: Number(x), y: Number(y), state }];
    });
    const side = (length: number, at: number[]): Side => ({
        length,
        from: at.length > 0 ? Math.max(0, Math.min(...at)) : Math.floor(length / 2),
        to: at.length > 0 ? Math.max(...at) : Math.floor(length / 2),
    });
    const across = side(
        width,
        placed.map(({ x }) => x),
    );
    const down = side(
        height,
        placed.map(({ y }) => y),
    );
    const lengths = cropLengths(across, down, units);
    if (!lengths) {
        throw new OpenPatternError(
            `This pattern needs a board of more than ${MAX_BOARD_CELLS} cells.`,
        );
    }
    const left = cropStart(across, lengths[0]);
    const top = cropStart(down, lengths[1]);
    return {
        size: { width: lengths[0], height: lengths[1] },
        cells: Object.fromEntries(
            placed.map(({ kind, x, y, state }) => [`${kind}:${x - left}:${y - top}`, state]),
        ),
    };
}

/** Fit a pattern onto a board of `geometry`, cropping a board too large to show. */
export async function fitOpenedPattern(
    backend: Pick<SimulationBackend, "previewTopology">,
    geometry: string,
    { topologySpec, cellsById, ...flags }: OpenedPattern,
    states: readonly number[],
): Promise<FittedPattern> {
    const { width, height, patch_depth, sizing_mode } = topologySpec;
    let cells: Readonly<SparseCells> = cellsById;
    let isCropped = false;
    const isEndless = runOf(flags) === "endless";
    let size: BoardSize = {
        width: Math.min(LARGEST_SIDE, Math.max(SMALLEST_SIDE, width)),
        height: Math.min(LARGEST_SIDE, Math.max(SMALLEST_SIDE, height)),
        patch_depth,
    };
    if (sizing_mode !== "patch_depth") {
        size = { width: Math.max(SMALLEST_SIDE, width), height: Math.max(SMALLEST_SIDE, height) };
        const sample = await backend.previewTopology({ geometry, grid_size: SMALLEST_SIDE });
        const { width: sampleWidth, height: sampleHeight } = sample.topology_spec;
        const cellsPerUnit = Math.ceil(sample.cells.length / (sampleWidth * sampleHeight));
        const units = Math.floor(MAX_BOARD_CELLS / Math.max(1, cellsPerUnit));
        if (Math.max(size.width, size.height) > LARGEST_SIDE || size.width * size.height > units) {
            if (isEndless) {
                // The board is only where the view starts, so the cells stay where they are.
                const scale = Math.min(1, Math.sqrt(units / (size.width * size.height)));
                const side = (length: number): number =>
                    Math.min(LARGEST_SIDE, Math.max(SMALLEST_SIDE, Math.floor(length * scale)));
                size = { width: side(size.width), height: side(size.height) };
            } else {
                ({ size, cells } = crop(cellsById, { ...topologySpec, ...size }, units));
                isCropped = true;
            }
        }
    }
    const preview = await backend.previewTopology({ geometry, ...size, traversal: "bfs" });
    const { order = [] } = preview;
    const known = new Set(order);
    const copies = isEndless ? createBoardCopies(preview) : null;
    const plane = copies && createWallPlane(preview, copies);
    const kept = Object.fromEntries(
        Object.entries(cells).flatMap(([id, state]) =>
            // A state the rule does not have counts as live.
            (known.has(id) || plane?.keyOf(id) !== undefined) && state !== 0
                ? [[id, states.includes(state) ? state : 1]]
                : [],
        ),
    );
    const total = Object.keys(cellsById).length;
    const missing = total - Object.keys(kept).length;
    if (total > 0 && missing === total) {
        throw new OpenPatternError("This pattern's cells do not belong to its tiling.");
    }
    // A cropped board could cut a kaleidoscope between two copies.
    const isPossible = isEndless ? plane !== null : !isCropped;
    return {
        size,
        cells: kept,
        seed: reconstructSeedBits(order, kept),
        run: isPossible ? runOf(flags) : "board",
        isCropped,
        missing,
    };
}

/** Whether a board already has this size. */
export function hasBoardSize(spec: TopologySpec, size: BoardSize): boolean {
    return (
        spec.width === size.width &&
        spec.height === size.height &&
        (spec.sizing_mode !== "patch_depth" || spec.patch_depth === size.patch_depth)
    );
}
