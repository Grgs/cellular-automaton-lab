/**
 * The endless tiling that a board is a part of.
 *
 * One block of cells, repeated at even steps, covers the whole plane. So a cell
 * anywhere is a copy of one in the block, and a view of any part of the tiling
 * takes no more than knowing which blocks reach into it.
 */

import type { BoardCopies, CellCopy } from "../standalone/wall-copies.js";
import type { WallPlane } from "../standalone/wall-plane.js";
import type { PointPayload, TopologyPreview, TopologyPreviewCell } from "../types/domain.js";
import { createCellFinder, createCellTracer, type CellPlace } from "./board-cells.js";
import type { WindowFrame } from "./board-window.js";
import { computeBounds, polygonArea } from "./compare-thumbnail.js";

/** A cell anywhere: the board's cell that it copies, how many blocks away, and its own center. */
export interface EndlessPlace extends CellPlace, CellCopy {}

export interface EndlessTiling {
    /** The block's cells, as indexes on the board. */
    readonly block: readonly number[];
    /** The area of an average cell. */
    readonly cellArea: number;
    at(x: number, y: number): EndlessPlace | null;
    /** Where a cell is, given the one in the block that it copies. */
    placeOf(cell: CellCopy): EndlessPlace;
    /** The cells whose centers are in a frame. */
    placesIn(frame: WindowFrame): EndlessPlace[];
    /** The copy of a cell in the block that is nearest to a point. */
    nearest(index: number, point: PointPayload): EndlessPlace;
    /**
     * The cells a straight line, or an upright rectangle, passes through: the
     * board's cells that they copy, or their own numbers on a plane.
     */
    line(from: EndlessPlace, to: EndlessPlace, plane?: WallPlane | null): number[];
    rectangle(from: EndlessPlace, to: EndlessPlace, plane?: WallPlane | null): number[];
    /** How far a block is from the one on the board. */
    offsetOf(columns: number, rows: number): PointPayload;
    /** How far each block that reaches into the frame is from the one on the board. */
    blocksIn(frame: WindowFrame): PointPayload[];
    /** The outlines of a cell and then of its neighbors, where they are. */
    outlines(place: CellPlace): PointPayload[][];
    /** The whole blocks that best take one point to another, and how far off they end. */
    blocksBetween(
        from: PointPayload,
        to: PointPayload,
    ): { columns: number; rows: number; gap: number };
}

function moved(cell: TopologyPreviewCell, dx: number, dy: number): TopologyPreviewCell {
    const move = ({ x, y }: PointPayload): PointPayload => ({ x: x + dx, y: y + dy });
    return { ...cell, center: move(cell.center), vertices: cell.vertices.map(move) };
}

export function createEndlessTiling(
    { cells }: Pick<TopologyPreview, "cells">,
    { block, across, down, around }: BoardCopies,
): EndlessTiling {
    const blockCells = block.flatMap((index) => {
        const cell = cells[index];
        return cell && cell.vertices.length >= 3 ? [{ index, cell }] : [];
    });
    const bounds = computeBounds(blockCells.map(({ cell }) => cell));
    /** A point in steps from block to block. Steps across are level. */
    const inSteps = ({ x, y }: PointPayload): [column: number, row: number] => {
        const row = y / down[1];
        return [(x - row * down[0]) / across, row];
    };
    const offset = (column: number, row: number): PointPayload => ({
        x: column * across + row * down[0],
        y: row * down[1],
    });

    // Every cell that reaches into the first block's own parallelogram, so that a
    // point moved there finds its cell.
    const near = blockCells.flatMap(({ index, cell }) => {
        const corners = cell.vertices.map(inSteps);
        const columns = corners.map(([column]) => column);
        const rows = corners.map(([, row]) => row);
        const found: { copy: CellCopy; cell: TopologyPreviewCell }[] = [];
        for (let row = Math.floor(-Math.max(...rows)); row <= 1 - Math.min(...rows); row += 1) {
            for (
                let column = Math.floor(-Math.max(...columns));
                column <= 1 - Math.min(...columns);
                column += 1
            ) {
                const { x, y } = offset(column, row);
                found.push({
                    copy: { index, columns: column, rows: row },
                    cell: moved(cell, x, y),
                });
            }
        }
        return found;
    });
    const finder = createCellFinder(near.map(({ cell }) => cell));

    function at(x: number, y: number): EndlessPlace | null {
        const [column, row] = inSteps({ x, y }).map(Math.floor) as [number, number];
        const from = offset(column, row);
        const found = near[finder.at(x - from.x, y - from.y)];
        return found
            ? {
                  index: found.copy.index,
                  columns: found.copy.columns + column,
                  rows: found.copy.rows + row,
                  center: {
                      x: found.cell.center.x + from.x,
                      y: found.cell.center.y + from.y,
                  },
              }
            : null;
    }

    function placeOf({ index, columns, rows }: CellCopy): EndlessPlace {
        const { x, y } = offset(columns, rows);
        const center = cells[index]?.center ?? { x: 0, y: 0 };
        return { index, columns, rows, center: { x: center.x + x, y: center.y + y } };
    }

    function nearest(index: number, { x, y }: PointPayload): EndlessPlace {
        const center = cells[index]?.center ?? { x: 0, y: 0 };
        const [column, row] = inSteps({ x: x - center.x, y: y - center.y });
        const away = (place: EndlessPlace): number =>
            Math.hypot(place.center.x - x, place.center.y - y);
        // Blocks are slanted, so the nearest may not be the one that rounding gives.
        return [0, 1]
            .flatMap((below) => [0, 1].map((right) => [right, below] as const))
            .map(([right, below]) =>
                placeOf({
                    index,
                    columns: Math.floor(column) + right,
                    rows: Math.floor(row) + below,
                }),
            )
            .reduce((best, place) => (away(place) < away(best) ? place : best));
    }

    function blocksIn({ x, y, width, height }: WindowFrame): [column: number, row: number][] {
        const found: [number, number][] = [];
        const lastRow = Math.floor((y + height - bounds.minY) / down[1]);
        for (let row = Math.ceil((y - bounds.maxY) / down[1]); row <= lastRow; row += 1) {
            const shift = row * down[0];
            const last = Math.floor((x + width - bounds.minX - shift) / across);
            for (
                let column = Math.ceil((x - bounds.maxX - shift) / across);
                column <= last;
                column += 1
            ) {
                found.push([column, row]);
            }
        }
        return found;
    }

    const blockOutlines = blockCells.map(({ cell }) => cell);
    const onBoard = createCellTracer(blockOutlines, (x, y) => at(x, y)?.index ?? -1);
    const trace =
        (shape: "line" | "rectangle") =>
        (from: EndlessPlace, to: EndlessPlace, plane?: WallPlane | null): number[] =>
            plane
                ? createCellTracer(blockOutlines, (x, y) => {
                      const place = at(x, y);
                      return place ? plane.keyAt(place) : -1;
                  })[shape](
                      { index: plane.keyAt(from), center: from.center },
                      { index: plane.keyAt(to), center: to.center },
                  )
                : onBoard[shape](from, to);

    const area = blockCells.reduce((total, { cell }) => total + polygonArea(cell.vertices), 0);
    return {
        block,
        cellArea: area / Math.max(1, blockCells.length),
        at,
        placeOf,
        placesIn(frame): EndlessPlace[] {
            const { x, y, width, height } = frame;
            return blocksIn(frame).flatMap(([columns, rows]) =>
                block
                    .map((index) => placeOf({ index, columns, rows }))
                    .filter(
                        ({ center }) =>
                            center.x >= x &&
                            center.x < x + width &&
                            center.y >= y &&
                            center.y < y + height,
                    ),
            );
        },
        nearest,
        offsetOf: offset,
        line: trace("line"),
        rectangle: trace("rectangle"),
        blocksIn: (frame) => blocksIn(frame).map(([column, row]) => offset(column, row)),
        outlines({ index, center }): PointPayload[][] {
            const onBoard = cells[index]?.center ?? center;
            return [{ index, columns: 0, rows: 0 }, ...around(index)].flatMap((neighbor) => {
                const cell = cells[neighbor.index];
                const { x, y } = offset(neighbor.columns, neighbor.rows);
                return cell
                    ? [moved(cell, x + center.x - onBoard.x, y + center.y - onBoard.y).vertices]
                    : [];
            });
        },
        blocksBetween(from, to) {
            const [column, row] = inSteps({ x: to.x - from.x, y: to.y - from.y });
            const columns = Math.round(column);
            const rows = Math.round(row);
            const { x, y } = offset(column - columns, row - rows);
            return { columns, rows, gap: Math.hypot(x, y) };
        },
    };
}
