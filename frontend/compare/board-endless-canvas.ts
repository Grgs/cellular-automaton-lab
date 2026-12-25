/**
 * Shows the part of an endless tiling that is on screen.
 *
 * As on a wall board, the empty tiling is a layer of its own, painted only when the
 * view changes, and where it only moves, just the part that is new. So the work
 * grows with what is on screen and not with how far the view has moved.
 */

import type { TopologyPreview } from "../types/domain.js";
import type { EndlessPlace, EndlessTiling } from "./board-endless.js";
import {
    createBlockPainter,
    createTilePainter,
    place,
    type Area,
    type LoneCell,
    type View,
} from "./board-endless-painters.js";
import type { SparseCells } from "./board-timeline.js";
import type { WindowFrame } from "./board-window.js";
import { cellPath, type ColorResolver } from "./canvas-cells.js";

const MARK = "var(--accent)";

/** How close two scales are when the view has only moved. */
const SAME_SCALE = 1e-9;

export interface EndlessCanvas {
    readonly element: HTMLCanvasElement;
    /** Show this part of the tiling, at this size in CSS pixels. */
    fit(frame: WindowFrame, width: number, height: number): void;
    /** Show these cells, given by their ids on the board, in every block of a tiling that repeats. */
    draw(cells: Readonly<SparseCells>, colorOf: (state: number) => string): void;
    /** Show these cells and no copies of them. */
    drawOnce(cells: readonly LoneCell[], colorOf: (state: number) => string): void;
    /** Point out a cell and its neighbors; null for none. */
    mark(cell: EndlessPlace | null): void;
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
    const blocks = "tiles" in tiling ? null : createBlockPainter(preview, tiling, resolveColor);
    const painter = "tiles" in tiling ? createTilePainter(preview, tiling, resolveColor) : blocks!;
    /** Set while the drawing is there only once. */
    let once: { cells: readonly LoneCell[]; colorOf: (state: number) => string } | null = null;
    let marked: EndlessPlace | null = null;
    let view: View | null = null;

    function wholeOf({ width, height }: HTMLCanvasElement): Area {
        return { x: 0, y: 0, width, height };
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
            painter.empty(context, at, wholeOf(empty));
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
                painter.empty(context, at, strip);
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
            if (once) {
                painter.once(context, view, wholeOf(element), once.cells, once.colorOf);
            } else {
                blocks?.repeated(context, view, wholeOf(element));
            }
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
            if (blocks?.repeat(cells, colorOf) || once) {
                once = null;
                paintCells();
            }
        },
        drawOnce(cells, colorOf): void {
            once = { cells, colorOf };
            paintCells();
        },
        mark(cell): void {
            if (cell !== marked) {
                marked = cell;
                paintCells();
            }
        },
    };
}
