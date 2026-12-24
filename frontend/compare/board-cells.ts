/** Finding a board's cells by where they are: under a point, along a line, in a frame. */

import { pointInPolygon } from "../canvas/geometry-mixed.js";
import type { PointPayload, TopologyPreview, TopologyPreviewCell } from "../types/domain.js";
import { polygonArea } from "./compare-thumbnail.js";

export interface CellFinder {
    /** The width of a square as large as the average cell. */
    readonly cellWidth: number;
    /** The index of the cell at a point; -1 where there is none. */
    at(x: number, y: number): number;
}

/** Looks cells up through square buckets, so a search does not visit the whole board. */
export function createCellFinder(cells: readonly TopologyPreviewCell[]): CellFinder {
    const outlined = cells.filter(({ vertices }) => vertices.length >= 3);
    const area = outlined.reduce((total, { vertices }) => total + polygonArea(vertices), 0);
    const cellWidth = Math.sqrt(area / Math.max(1, outlined.length)) || 1;
    const size = cellWidth * 2;
    const buckets = new Map<string, number[]>();
    cells.forEach(({ vertices }, index) => {
        if (vertices.length < 3) {
            return;
        }
        const xs = vertices.map(({ x }) => Math.floor(x / size));
        const ys = vertices.map(({ y }) => Math.floor(y / size));
        for (let column = Math.min(...xs); column <= Math.max(...xs); column += 1) {
            for (let row = Math.min(...ys); row <= Math.max(...ys); row += 1) {
                const key = `${column}:${row}`;
                const bucket = buckets.get(key);
                if (bucket) {
                    bucket.push(index);
                } else {
                    buckets.set(key, [index]);
                }
            }
        }
    });
    return {
        cellWidth,
        at(x, y): number {
            const bucket = buckets.get(`${Math.floor(x / size)}:${Math.floor(y / size)}`) ?? [];
            return bucket.find((index) => pointInPolygon(x, y, cells[index]?.vertices ?? [])) ?? -1;
        },
    };
}

export interface BoardShapes {
    /** The cells a straight line between two cells' centers passes through. */
    line(from: number, to: number): number[];
    /** The outline of the upright rectangle with these two cells at opposite corners. */
    rectangle(from: number, to: number): number[];
    /** The cells joined to this one that share its state. */
    region(cells: Uint8Array, start: number): number[];
}

export function createBoardShapes({ cells, neighbors }: TopologyPreview): BoardShapes {
    const finder = createCellFinder(cells);
    const smallest = cells.reduce(
        (least, { vertices }) =>
            vertices.length < 3 ? least : Math.min(least, polygonArea(vertices)),
        Infinity,
    );
    // Short enough not to step over the small cells at a disk's rim.
    const step = Math.min(finder.cellWidth / 6, Math.sqrt(smallest) / 3);

    function between(from: PointPayload, to: PointPayload, found: Set<number>): void {
        const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / step));
        for (let sample = 0; sample <= steps; sample += 1) {
            const along = sample / steps;
            const index = finder.at(
                from.x + (to.x - from.x) * along,
                from.y + (to.y - from.y) * along,
            );
            if (index >= 0) {
                found.add(index);
            }
        }
    }

    function trace(corners: readonly (PointPayload | undefined)[], ends: number[]): number[] {
        // The ends themselves, even where a center falls on an edge.
        const found = new Set(ends);
        corners.slice(1).forEach((corner, index) => {
            const previous = corners[index];
            if (previous && corner) {
                between(previous, corner, found);
            }
        });
        return [...found];
    }

    return {
        line: (from, to) => trace([cells[from]?.center, cells[to]?.center], [from, to]),
        rectangle(from, to): number[] {
            const start = cells[from]?.center;
            const end = cells[to]?.center;
            return start && end
                ? trace(
                      [start, { x: end.x, y: start.y }, end, { x: start.x, y: end.y }, start],
                      [from, to],
                  )
                : [];
        },
        region(states, start): number[] {
            const found = new Set([start]);
            for (const cell of found) {
                for (const neighbor of neighbors[cell] ?? []) {
                    if (states[neighbor] === states[start]) {
                        found.add(neighbor);
                    }
                }
            }
            return [...found];
        },
    };
}
