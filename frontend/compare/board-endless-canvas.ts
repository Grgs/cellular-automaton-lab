/**
 * Paints the part of an endless tiling that is on screen.
 *
 * The block's cells of one color are a single path, painted once for each block
 * in view, so the work grows with what is on screen and not with how far the view
 * has moved. As on a wall board, the empty tiling is a layer of its own, painted
 * only when the view changes, and where it only moves, just the part that is new.
 */

import type { PointPayload, TopologyPreview } from "../types/domain.js";
import type { CellPlace } from "./board-cells.js";
import type { EndlessTiling } from "./board-endless.js";
import type { SparseCells } from "./board-timeline.js";
import type { WindowFrame } from "./board-window.js";
import {
    EMPTY_LINE,
    LINE_PX,
    LIVE_LINE,
    addCell,
    cellPath,
    outlineWidth,
    type ColorResolver,
} from "./canvas-cells.js";
import { kindFills } from "./compare-thumbnail.js";

const MARK = "var(--accent)";
/** How close two edges' middles are when they are the same edge, in cell widths. */
const SAME_EDGE = 1e-3;

/** How close two scales are when the view has only moved. */
const SAME_SCALE = 1e-9;

export interface EndlessCanvas {
    readonly element: HTMLCanvasElement;
    /** Show this part of the tiling, at this size in CSS pixels. */
    fit(frame: WindowFrame, width: number, height: number): void;
    /** Show these cells, given by their ids on the board, in every block. */
    draw(cells: Readonly<SparseCells>, colorOf: (state: number) => string): void;
    /** Point out a cell and its neighbors; null for none. */
    mark(cell: CellPlace | null): void;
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
    /** Its edges, by their place in the block's list; a neighbor shares them. */
    edges: readonly number[];
}

/** What is on screen, in whole canvas pixels, so that a moved view can reuse them. */
interface View {
    /** Canvas pixels per unit of the board. */
    scale: number;
    /** The canvas's corner, in canvas pixels from the board's origin. */
    left: number;
    top: number;
    /** One CSS pixel in the board's units. */
    pixel: number;
}

/** A part of the canvas, in its pixels. */
interface Area {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** Cells painted together, and the lines around them, by width. */
interface Layer {
    fills: Map<string, Path2D>;
    /** Edges between two blocks with one color on both sides. */
    seams: Map<string, Path2D>;
    lines: Map<number, Path2D>;
}

export function createEndlessCanvas(
    preview: TopologyPreview,
    tiling: EndlessTiling,
    resolveColor: ColorResolver,
): EndlessCanvas {
    const element = document.createElement("canvas");
    element.className = "compare-thumb compare-endless";
    element.setAttribute("role", "img");
    const empty = document.createElement("canvas");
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
        const own = vertices.flatMap((from, corner): number[] => {
            const to = vertices[(corner + 1) % vertices.length] ?? from;
            return [edgeBetween(from, to, widest)];
        });
        return [{ id, fill: fillOf.get(kind) ?? "", vertices, edges: own }];
    });
    const background = layerOf(block, ({ fill }) => fill);
    let live = layerOf([], () => "");
    let shown = "";
    let marked: CellPlace | null = null;
    let view: View | null = null;

    /** The edge's place in the list. Drawn from both sides, it would come out darker. */
    function edgeBetween(from: PointPayload, to: PointPayload, widest: number): number {
        const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        const middleOf = (edge: Edge): PointPayload => ({
            x: (edge.from.x + edge.to.x) / 2,
            y: (edge.from.y + edge.to.y) / 2,
        });
        const known = edges.findIndex((edge) => tiling.gap(middle, middleOf(edge)) < same);
        const edge = edges[known];
        if (edge) {
            const { x, y } = middleOf(edge);
            edge.widest = Math.min(edge.widest, widest);
            edge.isSeam = Math.hypot(x - middle.x, y - middle.y) >= same;
            return known;
        }
        return edges.push({ from, to, widest, isSeam: false }) - 1;
    }

    function layerOf(cells: readonly BlockCell[], colorOf: (cell: BlockCell) => string): Layer {
        const layer: Layer = { fills: new Map(), seams: new Map(), lines: new Map() };
        const pathIn = <K>(paths: Map<K, Path2D>, key: K): Path2D => {
            const path = paths.get(key) ?? new Path2D();
            paths.set(key, path);
            return path;
        };
        const addEdge = (path: Path2D, { from, to }: Edge): void => {
            path.moveTo(from.x, from.y);
            path.lineTo(to.x, to.y);
        };
        const colorsBeside = new Map<number, string>();
        for (const cell of cells) {
            const color = colorOf(cell);
            addCell(pathIn(layer.fills, color), cell.vertices);
            for (const index of cell.edges) {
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
                addEdge(pathIn(layer.lines, Number(edge.widest.toPrecision(3))), edge);
            }
        }
        return layer;
    }

    /** Set a canvas up to draw what is this far from the board. */
    function place(context: CanvasRenderingContext2D, at: View, { x, y }: PointPayload): void {
        const { scale, left, top } = at;
        context.setTransform(scale, 0, 0, scale, x * scale - left, y * scale - top);
    }

    /** Paint a layer in an area, which is the whole canvas unless given. */
    function paint(
        context: CanvasRenderingContext2D,
        at: View,
        layer: Layer,
        line: string,
        { x, y, width, height }: Area = { x: 0, y: 0, ...sizeOf(element) },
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

    function sizeOf({ width, height }: HTMLCanvasElement): { width: number; height: number } {
        return { width, height };
    }

    /** Paint the empty tiling, keeping what the last view already shows of it. */
    function paintEmpty(at: View, last: View | null): void {
        const context = empty.getContext("2d");
        if (!context) {
            return;
        }
        const { width, height } = empty;
        const dx = last ? last.left - at.left : width;
        const dy = last ? last.top - at.top : height;
        const keeps =
            last !== null &&
            Math.abs(last.scale / at.scale - 1) < SAME_SCALE &&
            Math.abs(dx) < width &&
            Math.abs(dy) < height;
        context.resetTransform();
        if (!keeps) {
            context.clearRect(0, 0, width, height);
            paint(context, at, background, EMPTY_LINE);
            return;
        }
        context.globalCompositeOperation = "copy";
        context.drawImage(empty, dx, dy);
        context.globalCompositeOperation = "source-over";
        // The strips do not overlap: lines painted twice would come out darker.
        const strips: Area[] = [
            { x: dx > 0 ? 0 : width + dx, y: 0, width: Math.abs(dx), height },
            {
                x: Math.max(0, dx),
                y: dy > 0 ? 0 : height + dy,
                width: width - Math.abs(dx),
                height: Math.abs(dy),
            },
        ];
        for (const strip of strips) {
            if (strip.width > 0 && strip.height > 0) {
                context.save();
                context.resetTransform();
                context.beginPath();
                context.rect(strip.x, strip.y, strip.width, strip.height);
                context.clip();
                paint(context, at, background, EMPTY_LINE, strip);
                context.restore();
            }
        }
    }

    function paintMarks(context: CanvasRenderingContext2D, at: View): void {
        const [cell, ...neighbors] = marked ? tiling.outlines(marked) : [];
        if (!cell) {
            return;
        }
        // Less exact far from the board, where a path's numbers are large, but so
        // little that it does not show.
        place(context, at, { x: 0, y: 0 });
        context.strokeStyle = resolveColor(MARK);
        for (const [outlines, pixels] of [
            [neighbors, 2],
            [[cell], 4],
        ] as const) {
            context.lineWidth = at.pixel * pixels;
            outlines.forEach((vertices) => context.stroke(cellPath(vertices)));
        }
    }

    function paintCells(): void {
        const context = element.getContext("2d");
        if (context && view) {
            context.resetTransform();
            context.clearRect(0, 0, element.width, element.height);
            context.drawImage(empty, 0, 0);
            paint(context, view, live, LIVE_LINE);
            paintMarks(context, view);
        }
    }

    return {
        element,
        fit(frame, width, height): void {
            const ratio = window.devicePixelRatio || 1;
            const columns = Math.max(1, Math.round(width * ratio));
            const rows = Math.max(1, Math.round(height * ratio));
            const isResized = element.width !== columns || element.height !== rows;
            if (isResized || !view) {
                for (const canvas of [element, empty]) {
                    canvas.width = columns;
                    canvas.height = rows;
                }
            }
            const scale = columns / frame.width;
            const next = {
                scale,
                left: Math.round(frame.x * scale),
                top: Math.round(frame.y * scale),
                pixel: frame.width / width,
            };
            paintEmpty(next, isResized ? null : view);
            view = next;
            paintCells();
        },
        draw(cells, colorOf): void {
            const lit = block.filter(({ id }) => (cells[id] ?? 0) !== 0);
            const colorOfCell = ({ id }: BlockCell): string => colorOf(cells[id] ?? 0);
            const next = lit.map((cell) => `${cell.id} ${colorOfCell(cell)}`).join();
            if (next !== shown) {
                shown = next;
                live = layerOf(lit, colorOfCell);
                paintCells();
            }
        },
        mark(cell): void {
            if (cell !== marked) {
                marked = cell;
                paintCells();
            }
        },
    };
}
