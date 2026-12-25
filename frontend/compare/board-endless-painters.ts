/**
 * How an endless tiling's cells get onto a canvas.
 *
 * Where the tiling repeats, the block's cells of one color are a single path,
 * painted once for each block in view. Where it never does, each tile in view is
 * added to a path of its color.
 */

import type { PointPayload, TopologyPreview } from "../types/domain.js";
import type {
    EndlessPlace,
    RepeatingPlace,
    RepeatingTiling,
    TiledTiling,
} from "./board-endless.js";
import type { SparseCells } from "./board-timeline.js";
import {
    EMPTY_LINE,
    LINE_PX,
    LIVE_LINE,
    addCell,
    outlineWidth,
    type ColorResolver,
} from "./canvas-cells.js";
import { kindFills } from "./compare-thumbnail.js";

/** How close two edges' middles are when they are the same edge, in cell widths. */
const SAME_EDGE = 1e-3;

/** A live cell of a drawing that is there only once. */
export interface LoneCell extends EndlessPlace {
    readonly state: number;
}

/** What is on screen, in whole canvas pixels, so that a moved view can reuse them. */
export interface View {
    /** Canvas pixels per unit of the board. */
    scale: number;
    /** The canvas's corner, in canvas pixels from the board's origin. */
    left: number;
    top: number;
    /** One CSS pixel in the board's units. */
    pixel: number;
}

interface Size {
    width: number;
    height: number;
}

/** A part of the canvas, in its pixels. */
export interface Area extends Size {
    x: number;
    y: number;
}

export interface EndlessPainter {
    /** Paint the empty tiling in an area. */
    empty(context: CanvasRenderingContext2D, at: View, area: Area): void;
    /** Paint these cells and no copies of them. */
    once(
        context: CanvasRenderingContext2D,
        at: View,
        size: Size,
        cells: readonly LoneCell[],
        colorOf: (state: number) => string,
    ): void;
}

export interface BlockPainter extends EndlessPainter {
    /** Set which cells repeat, by their ids on the board; false when these did already. */
    repeat(cells: Readonly<SparseCells>, colorOf: (state: number) => string): boolean;
    /** Paint the cells that repeat, in every block. */
    repeated(context: CanvasRenderingContext2D, at: View, area: Area): void;
}

interface Edge {
    from: PointPayload;
    to: PointPayload;
    /** The widest line that suits the cells on both sides, in the board's units. */
    widest: number;
    /** Whether the cell on the other side belongs to the next block. */
    isSeam: boolean;
}

interface BlockCell {
    id: string;
    fill: string;
    vertices: readonly PointPayload[];
    edges: readonly CellEdge[];
}

/** An edge by its place in the block's list, which the cell on its other side shares. */
interface CellEdge {
    index: number;
    /** How many blocks away from the listed edge this cell has it. */
    columns: number;
    rows: number;
}

/** Cells painted together, and the lines around them, by width. */
interface Layer {
    fills: Map<string, Path2D>;
    /** Edges between two blocks with one color on both sides. */
    seams: Map<string, Path2D>;
    lines: Map<number, Path2D>;
}

function pathIn<K>(paths: Map<K, Path2D>, key: K): Path2D {
    const path = paths.get(key) ?? new Path2D();
    paths.set(key, path);
    return path;
}

function addEdge(path: Path2D, { from, to }: Pick<Edge, "from" | "to">): void {
    path.moveTo(from.x, from.y);
    path.lineTo(to.x, to.y);
}

/** Edges as wide as each other, near enough, are painted together. */
function lineKey({ widest }: Edge): number {
    return Number(widest.toPrecision(3));
}

function movedBy({ x, y }: PointPayload, by: PointPayload): PointPayload {
    return { x: x + by.x, y: y + by.y };
}

/** Set a canvas up to draw what is this far from the board. */
export function place(context: CanvasRenderingContext2D, at: View, { x, y }: PointPayload): void {
    const { scale, left, top } = at;
    context.setTransform(scale, 0, 0, scale, x * scale - left, y * scale - top);
}

/** The cells that show, where none reaches further than this from its center. */
function cellsInView(
    cells: readonly LoneCell[],
    { scale, left, top, pixel }: View,
    { width, height }: Size,
    reach: number,
): readonly LoneCell[] {
    const margin = reach + pixel;
    return cells.filter(
        ({ center: { x, y } }) =>
            x >= left / scale - margin &&
            x <= (left + width) / scale + margin &&
            y >= top / scale - margin &&
            y <= (top + height) / scale + margin,
    );
}

/** How far these cells reach from their centers, at most. */
function reachOf(cells: Iterable<TopologyPreview["cells"][number] | undefined>): number {
    let reach = 0;
    for (const { center, vertices } of [...cells].flatMap((cell) => cell ?? [])) {
        for (const { x, y } of vertices) {
            reach = Math.max(reach, Math.hypot(x - center.x, y - center.y));
        }
    }
    return reach;
}

export function createBlockPainter(
    preview: TopologyPreview,
    tiling: RepeatingTiling,
    resolveColor: ColorResolver,
): BlockPainter {
    const fillOf = kindFills(preview.cells);
    const same = Math.sqrt(tiling.cellArea) * SAME_EDGE;
    const edges: Edge[] = [];
    const block = tiling.block.flatMap((index): BlockCell[] => {
        const cell = preview.cells[index];
        if (!cell || cell.vertices.length < 3) {
            return [];
        }
        const { id, kind, vertices } = cell;
        const widest = outlineWidth(vertices, Infinity);
        const own = vertices.flatMap((from, corner): CellEdge[] => {
            const to = vertices[(corner + 1) % vertices.length] ?? from;
            return [edgeBetween(from, to, widest)];
        });
        return [{ id, fill: fillOf.get(kind) ?? "", vertices, edges: own }];
    });
    const blockCells = new Map(
        tiling.block.flatMap((index) => {
            const cell = block.find(({ id }) => id === preview.cells[index]?.id);
            return cell ? [[index, cell] as const] : [];
        }),
    );
    const reach = reachOf(tiling.block.map((index) => preview.cells[index]));
    const background = layerOf(block, ({ fill }) => fill);
    let live = layerOf([], () => "");
    let shown = "";

    /** The edge's place in the list. Drawn from both sides, it would come out darker. */
    function edgeBetween(from: PointPayload, to: PointPayload, widest: number): CellEdge {
        const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        const middleOf = (edge: Edge): PointPayload => ({
            x: (edge.from.x + edge.to.x) / 2,
            y: (edge.from.y + edge.to.y) / 2,
        });
        for (const [index, edge] of edges.entries()) {
            const { columns, rows, gap } = tiling.blocksBetween(middleOf(edge), middle);
            if (gap < same) {
                edge.widest = Math.min(edge.widest, widest);
                edge.isSeam = columns !== 0 || rows !== 0;
                return { index, columns, rows };
            }
        }
        const index = edges.push({ from, to, widest, isSeam: false }) - 1;
        return { index, columns: 0, rows: 0 };
    }

    function layerOf(cells: readonly BlockCell[], colorOf: (cell: BlockCell) => string): Layer {
        const layer: Layer = { fills: new Map(), seams: new Map(), lines: new Map() };
        const colorsBeside = new Map<number, string>();
        for (const cell of cells) {
            const color = colorOf(cell);
            addCell(pathIn(layer.fills, color), cell.vertices);
            for (const { index } of cell.edges) {
                const edge = edges[index];
                if (edge?.isSeam && colorsBeside.get(index) === color) {
                    addEdge(pathIn(layer.seams, color), edge);
                }
                colorsBeside.set(index, color);
            }
        }
        for (const index of colorsBeside.keys()) {
            const edge = edges[index];
            if (edge) {
                addEdge(pathIn(layer.lines, lineKey(edge)), edge);
            }
        }
        return layer;
    }

    /** Paint the cells in view of a drawing that is there only once. */
    function once(
        context: CanvasRenderingContext2D,
        at: View,
        size: Size,
        cells: readonly LoneCell[],
        colorOf: (state: number) => string,
    ): void {
        const { pixel } = at;
        const inView = cellsInView(cells, at, size, reach).map(({ key, state }) => ({
            ...tiling.placeOf(key),
            state,
        }));
        const [first] = inView;
        if (!first) {
            return;
        }
        // Measured from a cell in view, as a path's numbers are less exact far away.
        const originOf = ({ columns, rows }: Pick<RepeatingPlace, "columns" | "rows">) =>
            tiling.offsetOf(columns, rows);
        const origin = originOf(first);
        const fills = new Map<string, Path2D>();
        const lines = new Map<number, Path2D>();
        const drawn = new Set<string>();
        for (const { index, columns, rows, state } of inView) {
            const cell = blockCells.get(index);
            if (!cell) {
                continue;
            }
            const { x, y } = originOf({ columns, rows });
            const by = { x: x - origin.x, y: y - origin.y };
            addCell(
                pathIn(fills, colorOf(state)),
                cell.vertices.map((vertex) => movedBy(vertex, by)),
            );
            for (const own of cell.edges) {
                const edge = edges[own.index];
                const place = { columns: columns + own.columns, rows: rows + own.rows };
                const key = `${own.index}:${place.columns}:${place.rows}`;
                if (edge && !drawn.has(key)) {
                    drawn.add(key);
                    const shift = originOf(place);
                    const edgeBy = { x: shift.x - origin.x, y: shift.y - origin.y };
                    addEdge(pathIn(lines, lineKey(edge)), {
                        from: movedBy(edge.from, edgeBy),
                        to: movedBy(edge.to, edgeBy),
                    });
                }
            }
        }
        place(context, at, origin);
        for (const [color, path] of fills) {
            context.fillStyle = resolveColor(color);
            context.fill(path);
        }
        context.strokeStyle = LIVE_LINE;
        for (const [widest, path] of lines) {
            context.lineWidth = Math.min(LINE_PX * pixel, widest);
            context.stroke(path);
        }
    }

    /** Paint a layer in an area. */
    function paint(
        context: CanvasRenderingContext2D,
        at: View,
        layer: Layer,
        line: string,
        { x, y, width, height }: Area,
    ): void {
        const { scale, left, top, pixel } = at;
        const blocks = tiling.blocksIn({
            // A line reaches a little past its cell.
            x: (left + x) / scale - pixel,
            y: (top + y) / scale - pixel,
            width: width / scale + 2 * pixel,
            height: height / scale + 2 * pixel,
        });
        for (const [color, path] of layer.fills) {
            context.fillStyle = resolveColor(color);
            for (const offset of blocks) {
                place(context, at, offset);
                context.fill(path);
            }
        }
        // Where two blocks meet, each covers its half of the pixels only in part.
        context.lineWidth = pixel;
        for (const [color, path] of layer.seams) {
            context.strokeStyle = resolveColor(color);
            for (const offset of blocks) {
                place(context, at, offset);
                context.stroke(path);
            }
        }
        // Over every block's cells, or the next block would cover half of a line.
        context.strokeStyle = line;
        for (const [widest, path] of layer.lines) {
            context.lineWidth = Math.min(LINE_PX * pixel, widest);
            for (const offset of blocks) {
                place(context, at, offset);
                context.stroke(path);
            }
        }
    }

    return {
        empty: (context, at, area) => paint(context, at, background, EMPTY_LINE, area),
        once,
        repeat(cells, colorOf): boolean {
            const lit = block.filter(({ id }) => (cells[id] ?? 0) !== 0);
            const colorOfCell = ({ id }: BlockCell): string => colorOf(cells[id] ?? 0);
            const next = lit.map((cell) => `${cell.id} ${colorOfCell(cell)}`).join();
            if (next === shown) {
                return false;
            }
            shown = next;
            live = layerOf(lit, colorOfCell);
            return true;
        },
        repeated: (context, at, area) => paint(context, at, live, LIVE_LINE, area),
    };
}

export function createTilePainter(
    { cells: board }: TopologyPreview,
    { tiles }: TiledTiling,
    resolveColor: ColorResolver,
): EndlessPainter {
    const fillOf = kindFills(board);
    const reach = reachOf(board);
    /** One width suits every tile, so that an edge is drawn alike from both sides. */
    const widest = board.reduce(
        (least, { vertices }) => Math.min(least, outlineWidth(vertices, Infinity)),
        Infinity,
    );

    function paint(
        context: CanvasRenderingContext2D,
        at: View,
        keys: readonly number[],
        colorOf: (key: number, index: number) => string,
        line: string,
    ): void {
        const [first] = keys;
        if (first === undefined) {
            return;
        }
        // Measured from a tile in view, as a path's numbers are less exact far away.
        const origin = tiles.centerOf(first);
        const back = { x: -origin.x, y: -origin.y };
        const fills = new Map<string, Path2D>();
        // A single path, or lines painted from both sides would come out darker.
        const lines = new Path2D();
        keys.forEach((key, index) => {
            const outline = tiles.outlineOf(key).map((vertex) => movedBy(vertex, back));
            addCell(pathIn(fills, colorOf(key, index)), outline);
            addCell(lines, outline);
        });
        place(context, at, origin);
        for (const [color, path] of fills) {
            context.fillStyle = resolveColor(color);
            context.fill(path);
        }
        context.strokeStyle = line;
        context.lineWidth = Math.min(LINE_PX * at.pixel, widest);
        context.stroke(lines);
    }

    return {
        empty(context, at, { x, y, width, height }): void {
            const { scale, left, top, pixel } = at;
            const margin = reach + pixel;
            const keys = tiles.keysIn({
                x: (left + x) / scale - margin,
                y: (top + y) / scale - margin,
                width: width / scale + 2 * margin,
                height: height / scale + 2 * margin,
            });
            paint(context, at, keys, (key) => fillOf.get(tiles.kindOf(key)) ?? "", EMPTY_LINE);
        },
        once(context, at, size, cells, colorOf): void {
            const inView = cellsInView(cells, at, size, reach);
            const keys = inView.map(({ key }) => key);
            paint(context, at, keys, (_, index) => colorOf(inView[index]?.state ?? 0), LIVE_LINE);
        },
    };
}
