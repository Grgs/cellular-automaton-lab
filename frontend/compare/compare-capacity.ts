/**
 * One policy for how much a wall can hold.
 *
 * Stepping and drawing a generation costs time per cell, whether a few boards
 * hold the cells or many, so the limit counts cells. Narrow screens also cap
 * the boards, to keep each one legible. A wall is never cut down after a resize;
 * the limits only gate additions and runs.
 */

import { WALL_CELL_LIMIT } from "./compare-limits.js";

/**
 * Fewest tilings a live wall can hold. One board is enough: an opened pattern
 * starts alone, and others can join it. The play gate and the per-board remove
 * control both enforce this floor.
 */
export const MIN_WALL_TILINGS = 1;

const NARROW_SCREEN_PX = 640;
const NARROW_SCREEN_TILINGS = 4;

export type CellsOf = (geometry: string) => number;

const cellText = (cells: number): string => cells.toLocaleString("en-US");

function isNarrowScreen(): boolean {
    return globalThis.innerWidth <= NARROW_SCREEN_PX;
}

function totalCells(geometries: readonly string[], cellsOf: CellsOf): number {
    return geometries.reduce((total, geometry) => total + cellsOf(geometry), 0);
}

/** The limits in one sentence. */
export function wallLimitMessage(): string {
    const cells = `${cellText(WALL_CELL_LIMIT)} cells`;
    return isNarrowScreen()
        ? `This screen holds up to ${NARROW_SCREEN_TILINGS} tilings and ${cells}.`
        : `The wall holds up to ${cells}.`;
}

/** Why a tiling cannot join these others on the wall; null when it can. */
export function whyTilingDoesNotFit(
    geometry: string,
    others: readonly string[],
    cellsOf: CellsOf,
): string | null {
    if (isNarrowScreen() && others.length >= NARROW_SCREEN_TILINGS) {
        return `This screen holds up to ${NARROW_SCREEN_TILINGS} tilings.`;
    }
    const cells = cellsOf(geometry);
    const room = Math.max(0, WALL_CELL_LIMIT - totalCells(others, cellsOf));
    return cells <= room
        ? null
        : `This tiling needs ${cellText(cells)} cells, and the wall has room for ${cellText(room)}. Remove a tiling or choose a smaller grid.`;
}

/** Why these tilings cannot run together at their sizes; null when they can. */
export function wallSizeProblem(geometries: readonly string[], cellsOf: CellsOf): string | null {
    const cells = totalCells(geometries, cellsOf);
    return cells <= WALL_CELL_LIMIT
        ? null
        : `This wall would have ${cellText(cells)} cells, more than the limit of ${cellText(WALL_CELL_LIMIT)}. Choose a smaller grid or remove a tiling.`;
}
