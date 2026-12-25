/**
 * The endless tiling that a board is a part of.
 *
 * Where a tiling repeats, one block of cells at even steps covers the whole plane.
 * So a cell anywhere is a copy of one in the block, and a view of any part of the
 * tiling takes no more than knowing which blocks reach into it. Where a tiling never
 * repeats, its plane works out each tile in view.
 */

import type { BoardCopies, CellCopy } from "../standalone/wall-copies.js";
import type {
    RepeatingPlane,
    TiledPlane,
    TileSource,
    WallPlane,
} from "../standalone/wall-plane.js";
import type { PointPayload, TopologyPreview, TopologyPreviewCell } from "../types/domain.js";
import { createCellFinder, createCellTracer } from "./board-cells.js";
import type { WindowFrame } from "./board-window.js";
import { computeBounds, polygonArea } from "./compare-thumbnail.js";

/** A cell anywhere, by its number on the plane, and its center. */
export interface EndlessPlace {
    readonly key: number;
    readonly center: PointPayload;
}

interface TilingBasics {
    /** The area of an average cell. */
    readonly cellArea: number;
    at(x: number, y: number): EndlessPlace | null;
    placeOf(key: number): EndlessPlace;
    /** A cell with its id and its outline, where it is. */
    cellOf(key: number): TopologyPreviewCell;
    /** The cells whose centers are in a frame. */
    placesIn(frame: WindowFrame): EndlessPlace[];
    /** The cells a straight line, or an upright rectangle, passes through. */
    line(from: EndlessPlace, to: EndlessPlace): number[];
    rectangle(from: EndlessPlace, to: EndlessPlace): number[];
    /** The outlines of a cell and then of its neighbors. */
    outlines(place: EndlessPlace): PointPayload[][];
}

/** A cell that is also a copy of one on the board, so many blocks away from it. */
export interface RepeatingPlace extends EndlessPlace, CellCopy {}

export interface RepeatingTiling extends TilingBasics {
    /** The block's cells, as indexes on the board. */
    readonly block: readonly number[];
    placeOf(key: number): RepeatingPlace;
    /** The copy of a cell in the block that is nearest to a point. */
    nearest(index: number, point: PointPayload): RepeatingPlace;
    /** How far a block is from the one on the board. */
    offsetOf(columns: number, rows: number): PointPayload;
    /** How far each block that reaches into the frame is from the one on the board. */
    blocksIn(frame: WindowFrame): PointPayload[];
    /** The whole blocks that best take one point to another, and how far off they end. */
    blocksBetween(
        from: PointPayload,
        to: PointPayload,
    ): { columns: number; rows: number; gap: number };
}

export interface TiledTiling extends TilingBasics {
    readonly tiles: TileSource;
}

export type EndlessTiling = RepeatingTiling | TiledTiling;

/** What follows from where the cells are and which are neighbors. */
function shapesOn(
    cells: readonly TopologyPreviewCell[],
    { neighborsOf }: Pick<WallPlane, "neighborsOf">,
    { at, cellOf }: Pick<TilingBasics, "at" | "cellOf">,
): Pick<TilingBasics, "line" | "rectangle" | "outlines"> {
    const tracer = createCellTracer(cells, (x, y) => at(x, y)?.key ?? -1);
    const trace =
        (shape: "line" | "rectangle") =>
        (from: EndlessPlace, to: EndlessPlace): number[] =>
            tracer[shape](
                { index: from.key, center: from.center },
                { index: to.key, center: to.center },
            );
    return {
        line: trace("line"),
        rectangle: trace("rectangle"),
        outlines: ({ key }) => [key, ...neighborsOf(key)].map((cell) => cellOf(cell).vertices),
    };
}

/** The whole of a tiling that never repeats. */
export function createTiledTiling(
    { cells }: Pick<TopologyPreview, "cells">,
    plane: TiledPlane,
): TiledTiling {
    const { tiles } = plane;
    const area = cells.reduce((total, { vertices }) => total + polygonArea(vertices), 0);
    const placeOf = (key: number): EndlessPlace => ({ key, center: tiles.centerOf(key) });
    const at = (x: number, y: number): EndlessPlace | null => {
        const key = tiles.at(x, y);
        return key < 0 ? null : placeOf(key);
    };
    const cellOf = (key: number): TopologyPreviewCell => ({
        id: tiles.idOf(key),
        kind: tiles.kindOf(key),
        center: tiles.centerOf(key),
        vertices: tiles.outlineOf(key),
    });
    return {
        tiles,
        cellArea: area / Math.max(1, cells.length),
        at,
        placeOf,
        cellOf,
        placesIn: (frame) => tiles.keysIn(frame).map(placeOf),
        ...shapesOn(cells, plane, { at, cellOf }),
    };
}

function moved(cell: TopologyPreviewCell, dx: number, dy: number): TopologyPreviewCell {
    const move = ({ x, y }: PointPayload): PointPayload => ({ x: x + dx, y: y + dy });
    return { ...cell, center: move(cell.center), vertices: cell.vertices.map(move) };
}

/** The whole of a tiling that repeats. */
export function createRepeatingTiling(
    { cells }: Pick<TopologyPreview, "cells">,
    { block, across, down }: BoardCopies,
    plane: RepeatingPlane,
): RepeatingTiling {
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

    function placed(copy: CellCopy): RepeatingPlace {
        const { x, y } = offset(copy.columns, copy.rows);
        const center = cells[copy.index]?.center ?? { x: 0, y: 0 };
        return {
            ...copy,
            key: plane.keyAt(copy),
            center: { x: center.x + x, y: center.y + y },
        };
    }

    function at(x: number, y: number): RepeatingPlace | null {
        const [column, row] = inSteps({ x, y }).map(Math.floor) as [number, number];
        const from = offset(column, row);
        const { copy } = near[finder.at(x - from.x, y - from.y)] ?? {};
        return copy
            ? placed({
                  index: copy.index,
                  columns: copy.columns + column,
                  rows: copy.rows + row,
              })
            : null;
    }

    function cellOf(key: number): TopologyPreviewCell {
        const { index, columns, rows } = plane.copyOf(key);
        const { x, y } = offset(columns, rows);
        const cell = cells[index] ?? { id: "", kind: "", center: { x: 0, y: 0 }, vertices: [] };
        return { ...moved(cell, x, y), id: plane.idOf(key) };
    }

    function nearest(index: number, { x, y }: PointPayload): RepeatingPlace {
        const center = cells[index]?.center ?? { x: 0, y: 0 };
        const [column, row] = inSteps({ x: x - center.x, y: y - center.y });
        const away = (place: EndlessPlace): number =>
            Math.hypot(place.center.x - x, place.center.y - y);
        // Blocks are slanted, so the nearest may not be the one that rounding gives.
        return [0, 1]
            .flatMap((below) => [0, 1].map((right) => [right, below] as const))
            .map(([right, below]) =>
                placed({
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

    const area = blockCells.reduce((total, { cell }) => total + polygonArea(cell.vertices), 0);
    return {
        block,
        cellArea: area / Math.max(1, blockCells.length),
        at,
        placeOf: (key) => placed(plane.copyOf(key)),
        cellOf,
        placesIn(frame): RepeatingPlace[] {
            const { x, y, width, height } = frame;
            return blocksIn(frame).flatMap(([columns, rows]) =>
                block
                    .map((index) => placed({ index, columns, rows }))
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
        blocksIn: (frame) => blocksIn(frame).map(([column, row]) => offset(column, row)),
        ...shapesOn(
            blockCells.map(({ cell }) => cell),
            plane,
            { at, cellOf },
        ),
        blocksBetween(from, to) {
            const [column, row] = inSteps({ x: to.x - from.x, y: to.y - from.y });
            const columns = Math.round(column);
            const rows = Math.round(row);
            const { x, y } = offset(column - columns, row - rows);
            return { columns, rows, gap: Math.hypot(x, y) };
        },
    };
}
