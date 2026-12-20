/**
 * The part of a board the wall shows: a window centered where the seed lands.
 *
 * A patch has a ragged edge, so fitting all of it into a tile leaves the cells
 * small and the corners bare. The window shows a given number of cells instead,
 * and closes in further where the patch would not fill it.
 */

import { pointInPolygon } from "../canvas/geometry-mixed.js";
import type { PointPayload, TopologyPreview } from "../types/domain.js";
import { computeBounds, polygonArea } from "./compare-thumbnail.js";

/** Past this few cells, a patch too thin to fill a window shows bare corners instead. */
const FEWEST_CELLS = 150;
/** How far apart the window's edge is checked, in cell widths. */
const EDGE_SAMPLE = 0.4;
/** Rounded vertices leave hairline gaps; look this far to either side, in cell widths. */
const GAP = 0.02;

export interface WindowFrame {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface BoardWindow {
    /** The part of the board, for a tile of this shape, that holds about `visibleCells` cells. */
    frame(width: number, height: number, visibleCells: number): WindowFrame;
}

/** Whether a point lies on the tiling, looked up through square buckets of cells. */
function tilingTest(
    polygons: readonly PointPayload[][],
    cellWidth: number,
): (x: number, y: number) => boolean {
    const size = cellWidth * 2;
    const buckets = new Map<string, PointPayload[][]>();
    for (const polygon of polygons) {
        const xs = polygon.map(({ x }) => Math.floor(x / size));
        const ys = polygon.map(({ y }) => Math.floor(y / size));
        for (let column = Math.min(...xs); column <= Math.max(...xs); column += 1) {
            for (let row = Math.min(...ys); row <= Math.max(...ys); row += 1) {
                const key = `${column}:${row}`;
                const bucket = buckets.get(key);
                if (bucket) {
                    bucket.push(polygon);
                } else {
                    buckets.set(key, [polygon]);
                }
            }
        }
    }
    const covers = (x: number, y: number): boolean =>
        (buckets.get(`${Math.floor(x / size)}:${Math.floor(y / size)}`) ?? []).some((polygon) =>
            pointInPolygon(x, y, polygon),
        );
    const gap = cellWidth * GAP;
    return (x, y) =>
        covers(x, y) ||
        covers(x + gap, y + gap) ||
        covers(x - gap, y - gap) ||
        covers(x + gap, y - gap) ||
        covers(x - gap, y + gap);
}

export function createBoardWindow({ cells, center }: TopologyPreview): BoardWindow {
    const polygons = cells.map(({ vertices }) => vertices).filter(({ length }) => length >= 3);
    const bounds = computeBounds(cells);
    const fullWidth = Math.max(bounds.maxX - bounds.minX, 1e-6);
    const fullHeight = Math.max(bounds.maxY - bounds.minY, 1e-6);
    const cellArea =
        polygons.reduce((total, polygon) => total + polygonArea(polygon), 0) /
            Math.max(1, polygons.length) || fullWidth * fullHeight;
    const cellWidth = Math.sqrt(cellArea);
    const isOnTiling = tilingTest(polygons, cellWidth);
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

    return {
        frame(width, height, visibleCells): WindowFrame {
            const aspect = width / height;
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
    };
}
