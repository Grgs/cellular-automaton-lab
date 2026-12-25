/**
 * Which cells of a repeating tiling's board are copies of each other.
 *
 * A kaleidoscope drawing lights every copy of a cell at once, so the board shows
 * a part of one endless pattern. The board itself has a rim, where cells lack
 * neighbors. Here they get them back: a neighbor off the board is always in the
 * same state as its copy on it, so the copy stands in. A drawing stepped this way
 * runs as it would on the endless tiling.
 *
 * `tests/unit/test_wall_engine_parity.py` runs this file directly in Node, so keep
 * its imports type-only.
 */

import type { TilingRepeats, TopologyPreview } from "../types/domain.js";

/** About how many cells lie between one copy and the next, there and down. */
const CELLS_PER_BLOCK = 64;

/** A cell of the endless tiling: a cell on the board, and how many blocks away the copy of it is. */
export interface CellCopy {
    readonly index: number;
    readonly columns: number;
    readonly rows: number;
}

type NeighborStep = readonly [tile: number, dx: number, dy: number];

export interface BoardCopies {
    /** The units from one copy to the next, across and down. */
    readonly period: readonly [columns: number, rows: number];
    /** How far apart they are on the board: straight across, and down. */
    readonly across: number;
    readonly down: readonly [x: number, y: number];
    /** Per cell, its neighbors on the endless tiling. One that stands in twice is listed twice. */
    readonly neighbors: readonly (readonly number[])[];
    /** The steps, in units, from a tile in this row of units to its neighbors. */
    steps(tile: number, y: number): readonly NeighborStep[];
    /** Where a cell's neighbors are on the endless tiling. */
    around(index: number): readonly CellCopy[];
    /** The cell of the endless tiling with this tile, in this unit; its index is in `block`. */
    find(tile: number, x: number, y: number): CellCopy | null;
    /** One cell of every kind of copy. */
    readonly block: readonly number[];
    /** The cell and all its copies on the board. */
    of(index: number): readonly number[];
    /** Whether every cell is in the same state as its copies. */
    isRepeating(cells: Uint8Array): boolean;
}

/** The steps from a tile in a row of units to its neighbors on the endless tiling. */
function neighborSteps(
    { places, shifted }: TilingRepeats,
    neighbors: readonly (readonly number[])[],
): BoardCopies["steps"] {
    // Cells of one kind have the same steps to their neighbors, and somewhere on
    // the board is one that has each of them.
    const kindOf = (tile: number, y: number): string => `${tile}:${shifted ? Math.abs(y % 2) : 0}`;
    const steps = new Map<string, Map<string, NeighborStep>>();
    places.forEach(([tile, x, y], index) => {
        const known = steps.get(kindOf(tile, y)) ?? new Map<string, NeighborStep>();
        steps.set(kindOf(tile, y), known);
        for (const neighbor of neighbors[index] ?? []) {
            const [otherTile, otherX, otherY] = places[neighbor] ?? [tile, x, y];
            const step = [otherTile, otherX - x, otherY - y] as const;
            known.set(step.join(":"), step);
        }
    });
    const lists = new Map([...steps].map(([kind, known]) => [kind, [...known.values()]]));
    return (tile, y) => lists.get(kindOf(tile, y)) ?? [];
}

/** Null for a tiling that does not repeat, or a board too small to show how it does. */
export function createBoardCopies({
    neighbors,
    repeats,
    topology_spec,
}: Pick<TopologyPreview, "neighbors" | "repeats" | "topology_spec">): BoardCopies | null {
    // With rows that alternate, two do not show what lies above the first kind.
    if (!repeats || (repeats.shifted && topology_spec.height < 3)) {
        return null;
    }
    const { places, unit, tiles, shifted, skew, checkerboard } = repeats;
    // Blocks of units, about as wide as they are high.
    const side = Math.sqrt((CELLS_PER_BLOCK * unit[0] * unit[1]) / tiles);
    const unitsAlong = (length: number, size: number, step: number): number =>
        Math.min(
            Math.max(1, Math.round(side / length / step)) * step,
            Math.max(1, Math.floor(size / step)) * step,
        );
    const columns = unitsAlong(unit[0], topology_spec.width, checkerboard ? 2 : 1);
    const rows = unitsAlong(unit[1], topology_spec.height, checkerboard || shifted ? 2 : 1);
    const modulo = (value: number, size: number): number => ((value % size) + size) % size;
    const keyOf = (face: number, x: number, y: number): string =>
        `${face}:${modulo(x, columns)}:${modulo(y, rows)}`;

    const groups = new Map<string, number[]>();
    const indexes = new Map<string, number>();
    places.forEach(([face, x, y], index) => {
        const key = keyOf(face, x, y);
        const group = groups.get(key);
        if (group) {
            group.push(index);
        } else {
            groups.set(key, [index]);
        }
        indexes.set(`${face}:${x}:${y}`, index);
    });

    const stepsFrom = neighborSteps(repeats, neighbors);

    function find(face: number, x: number, y: number): CellCopy | null {
        const copy = groups.get(keyOf(face, x, y))?.[0];
        const [, copyX, copyY] = places[copy ?? -1] ?? [];
        return copy === undefined || copyX === undefined || copyY === undefined
            ? null
            : { index: copy, columns: (x - copyX) / columns, rows: (y - copyY) / rows };
    }

    return {
        period: [columns, rows],
        across: columns * unit[0],
        down: [rows * skew, rows * unit[1]],
        neighbors: places.map(([face, x, y]) =>
            stepsFrom(face, y).flatMap(
                ([otherFace, dx, dy]) =>
                    indexes.get(`${otherFace}:${x + dx}:${y + dy}`) ??
                    groups.get(keyOf(otherFace, x + dx, y + dy))?.[0] ??
                    [],
            ),
        ),
        steps: stepsFrom,
        around(index): CellCopy[] {
            const [face, x, y] = places[index] ?? [-1, 0, 0];
            return stepsFrom(face, y).flatMap(
                ([otherFace, dx, dy]) => find(otherFace, x + dx, y + dy) ?? [],
            );
        },
        find,
        block: [...groups.values()].flatMap(([first]) => first ?? []),
        of(index): readonly number[] {
            const [face, x, y] = places[index] ?? [-1, 0, 0];
            return groups.get(keyOf(face, x, y)) ?? [];
        },
        isRepeating: (cells) =>
            [...groups.values()].every((group) =>
                group.every((index) => cells[index] === cells[group[0] ?? 0]),
            ),
    };
}
