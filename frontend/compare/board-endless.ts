/**
 * The endless tiling that a kaleidoscope board is a part of.
 *
 * One block of cells, repeated at even steps, covers the whole plane. So a cell
 * anywhere is a copy of one in the block, and a view of any part of the tiling
 * takes no more than knowing which blocks reach into it.
 */

import type { BoardCopies } from "../standalone/wall-copies.js";
import type { PointPayload, TopologyPreview, TopologyPreviewCell } from "../types/domain.js";
import { createCellFinder, createCellTracer, type CellPlace } from "./board-cells.js";
import type { WindowFrame } from "./board-window.js";
import { computeBounds, polygonArea } from "./compare-thumbnail.js";

export interface EndlessTiling {
    /** The block's cells, as indexes on the board. */
    readonly block: readonly number[];
    /** The area of an average cell. */
    readonly cellArea: number;
    /** The cell at a point: the board's cell that it copies, and its own center. */
    at(x: number, y: number): CellPlace | null;
    /** The cells a straight line, or an upright rectangle, passes through. */
    line(from: CellPlace, to: CellPlace): number[];
    rectangle(from: CellPlace, to: CellPlace): number[];
    /** How far each block that reaches into the frame is from the one on the board. */
    blocksIn(frame: WindowFrame): PointPayload[];
    /** The outlines of a cell and then of its neighbors, where they are. */
    outlines(place: CellPlace): PointPayload[][];
    /** How far apart two points are, going by the shorter way around the block. */
    gap(from: PointPayload, to: PointPayload): number;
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
        const found: { index: number; cell: TopologyPreviewCell }[] = [];
        for (let row = Math.floor(-Math.max(...rows)); row <= 1 - Math.min(...rows); row += 1) {
            for (
                let column = Math.floor(-Math.max(...columns));
                column <= 1 - Math.min(...columns);
                column += 1
            ) {
                const { x, y } = offset(column, row);
                found.push({ index, cell: moved(cell, x, y) });
            }
        }
        return found;
    });
    const finder = createCellFinder(near.map(({ cell }) => cell));

    function at(x: number, y: number): CellPlace | null {
        const [column, row] = inSteps({ x, y });
        const from = offset(Math.floor(column), Math.floor(row));
        const found = near[finder.at(x - from.x, y - from.y)];
        return found
            ? {
                  index: found.index,
                  center: {
                      x: found.cell.center.x + from.x,
                      y: found.cell.center.y + from.y,
                  },
              }
            : null;
    }

    const area = blockCells.reduce((total, { cell }) => total + polygonArea(cell.vertices), 0);
    return {
        block,
        cellArea: area / Math.max(1, blockCells.length),
        at,
        ...createCellTracer(
            blockCells.map(({ cell }) => cell),
            (x, y) => at(x, y)?.index ?? -1,
        ),
        blocksIn({ x, y, width, height }): PointPayload[] {
            const found: PointPayload[] = [];
            const lastRow = Math.floor((y + height - bounds.minY) / down[1]);
            for (let row = Math.ceil((y - bounds.maxY) / down[1]); row <= lastRow; row += 1) {
                const shift = row * down[0];
                const last = Math.floor((x + width - bounds.minX - shift) / across);
                for (
                    let column = Math.ceil((x - bounds.maxX - shift) / across);
                    column <= last;
                    column += 1
                ) {
                    found.push(offset(column, row));
                }
            }
            return found;
        },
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
        gap(from, to): number {
            const [column, row] = inSteps({ x: to.x - from.x, y: to.y - from.y });
            const { x, y } = offset(column - Math.round(column), row - Math.round(row));
            return Math.hypot(x, y);
        },
    };
}
