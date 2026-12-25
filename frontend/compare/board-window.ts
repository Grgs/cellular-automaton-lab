/**
 * The part of a board the wall shows: a window centered where the seed lands.
 *
 * A patch has a ragged edge, so fitting all of it into a tile leaves the cells
 * small and the corners bare. The window shows a given number of cells instead,
 * and closes in further where the patch would not fill it. A hyperbolic board is
 * the exception: its rim is part of the picture, so the window holds all of it.
 */

import type { TopologyPreview } from "../types/domain.js";
import { createCellFinder } from "./board-cells.js";
import {
    type BoardLimits,
    createFilledLimits,
    limitsAround,
    type ViewLimits,
} from "./board-limits.js";
import { computeBounds } from "./compare-thumbnail.js";

/** Past this few cells, a patch too thin to fill a window shows bare corners instead. */
const FEWEST_CELLS = 150;
/** A board whose fullest view holds fewer cells than this is shown whole, edge and all. */
const FEWEST_FILLED_CELLS = 50;
/** How far apart the window's edge is checked, in cell widths. */
const EDGE_SAMPLE = 0.4;
/** Rounded vertices leave hairline gaps; look this far to either side, in cell widths. */
const GAP = 0.02;
/** The space around a disk, as a share of its size. */
const DISK_MARGIN = 0.02;

export interface WindowFrame {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface BoardWindow {
    /** The part of the board, for a tile of this shape, that holds about `visibleCells` cells. */
    frame(width: number, height: number, visibleCells: number): WindowFrame;
    /** How far a view of this shape may zoom out and move. */
    limits(width: number, height: number): ViewLimits;
}

export function createBoardWindow({ cells, center, disk }: TopologyPreview): BoardWindow {
    const bounds = computeBounds(cells);
    const fullWidth = Math.max(bounds.maxX - bounds.minX, 1e-6);
    const fullHeight = Math.max(bounds.maxY - bounds.minY, 1e-6);
    const finder = createCellFinder(cells);
    const { cellWidth } = finder;
    const cellArea = cellWidth ** 2;
    const gap = cellWidth * GAP;
    const covers = (x: number, y: number): boolean => finder.at(x, y) >= 0;
    const isOnTiling = (x: number, y: number): boolean =>
        covers(x, y) ||
        covers(x + gap, y + gap) ||
        covers(x - gap, y - gap) ||
        covers(x + gap, y - gap) ||
        covers(x - gap, y + gap);
    const filledHeights = new Map<string, number>();

    /** A patch has no holes, so a window whose whole edge is on it is full of cells. */
    function isFilled(width: number, height: number): boolean {
        const left = center.x - width / 2;
        const top = center.y - height / 2;
        const columns = Math.ceil(width / (cellWidth * EDGE_SAMPLE));
        const rows = Math.ceil(height / (cellWidth * EDGE_SAMPLE));
        for (let step = 0; step <= columns; step += 1) {
            const x = left + (width * step) / columns;
            if (!isOnTiling(x, top) || !isOnTiling(x, top + height)) {
                return false;
            }
        }
        for (let step = 0; step <= rows; step += 1) {
            const y = top + (height * step) / rows;
            if (!isOnTiling(left, y) || !isOnTiling(left + width, y)) {
                return false;
            }
        }
        return true;
    }

    /** The height of the largest window of this shape that the patch fills. */
    function filledHeight(aspect: number): number {
        const key = aspect.toFixed(2);
        const known = filledHeights.get(key);
        if (known !== undefined) {
            return known;
        }
        let filled = 0;
        let tooBig = Math.max(fullHeight, fullWidth / aspect);
        for (let round = 0; round < 12; round += 1) {
            const middle = (filled + tooBig) / 2;
            if (isFilled(middle * aspect, middle)) {
                filled = middle;
            } else {
                tooBig = middle;
            }
        }
        filledHeights.set(key, filled);
        return filled;
    }

    const whole = { x: bounds.minX, y: bounds.minY, width: fullWidth, height: fullHeight };
    /** The height of a window of this shape with all of the board and a little space. */
    const roomyHeight = (aspect: number): number =>
        Math.max(fullHeight, fullWidth / aspect) * (1 + 2 * DISK_MARGIN);
    let filledLimits: BoardLimits | null = null;

    return {
        frame(width, height, visibleCells): WindowFrame {
            const aspect = width / height;
            if (disk) {
                const all = roomyHeight(aspect);
                return {
                    x: bounds.minX + (fullWidth - all * aspect) / 2,
                    y: bounds.minY + (fullHeight - all) / 2,
                    width: all * aspect,
                    height: all,
                };
            }
            const wanted = Math.sqrt((visibleCells * cellArea) / aspect);
            const least = Math.sqrt((FEWEST_CELLS * cellArea) / aspect);
            const shown = Math.min(wanted, Math.max(filledHeight(aspect), least));
            const shownWidth = shown * aspect;
            return {
                x: center.x - shownWidth / 2,
                y: center.y - shown / 2,
                width: shownWidth,
                height: shown,
            };
        },
        limits(width, height): ViewLimits {
            const aspect = width / height;
            if (!disk) {
                filledLimits ??= createFilledLimits(
                    whole,
                    center,
                    cellWidth * EDGE_SAMPLE,
                    isOnTiling,
                );
                const filled = filledLimits(aspect);
                if (filled.tallest ** 2 * aspect >= FEWEST_FILLED_CELLS * cellArea) {
                    return filled;
                }
            }
            return limitsAround(whole, roomyHeight(aspect));
        },
    };
}
