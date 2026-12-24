/**
 * Paints a wall board's cells on a canvas.
 *
 * Changing an SVG cell makes the browser draw its whole board again, which on a
 * large wall took far longer than running the rules. Here the empty tiling is
 * drawn once per size, and each generation adds only its live cells. The board's
 * SVG stays on top, unpainted, to find cells under the pointer and mark them.
 */

import type { TopologyPreview } from "../types/domain.js";
import type { SparseCells } from "./board-timeline.js";
import type { WindowFrame } from "./board-window.js";
import { cellPath, outlineWidth, type ColorResolver } from "./canvas-cells.js";
import { kindFills } from "./compare-thumbnail.js";

const LINE_PX = 0.8;
const EMPTY_LINE = "rgba(31, 36, 48, 0.14)";
const LIVE_LINE = "rgba(248, 241, 229, 0.4)";

export interface BoardCanvas {
    readonly element: HTMLCanvasElement;
    /** Show this part of the board, at this size in CSS pixels. */
    fit(frame: WindowFrame, width: number, height: number): void;
    /** Show these cells; nothing is drawn when they and their colors are already shown. */
    draw(cells: Readonly<SparseCells>, colorOf: (state: number) => string): void;
}

interface CanvasCell {
    path: Path2D;
    fill: string;
    /** The widest outline that suits a cell of this size, in the board's units. */
    widest: number;
    left: number;
    top: number;
    right: number;
    bottom: number;
}

function sameCells(left: Readonly<SparseCells>, right: Readonly<SparseCells>): boolean {
    const ids = Object.keys(left);
    return ids.length === Object.keys(right).length && ids.every((id) => left[id] === right[id]);
}

export function createBoardCanvas(
    preview: TopologyPreview,
    resolveColor: ColorResolver,
): BoardCanvas {
    const element = document.createElement("canvas");
    element.className = "compare-board-canvas";
    element.setAttribute("aria-hidden", "true");
    const empty = document.createElement("canvas");
    /** Every cell with an outline; made when the board first has a size. */
    let outlines: Map<string, CanvasCell> | null = null;
    let inView = new Map<string, CanvasCell>();
    let view: { frame: WindowFrame; width: number; height: number; ratio: number } | null = null;
    let cells: Readonly<SparseCells> = {};
    let colors = new Map<number, string>();

    function outline(): Map<string, CanvasCell> {
        const fills = kindFills(preview.cells);
        return new Map(
            preview.cells
                .filter(({ vertices }) => vertices.length >= 3)
                .map(({ id, kind, vertices }) => {
                    const xs = vertices.map(({ x }) => x);
                    const ys = vertices.map(({ y }) => y);
                    return [
                        id,
                        {
                            path: cellPath(vertices),
                            fill: fills.get(kind) ?? "",
                            widest: outlineWidth(vertices, Infinity),
                            left: Math.min(...xs),
                            top: Math.min(...ys),
                            right: Math.max(...xs),
                            bottom: Math.max(...ys),
                        },
                    ];
                }),
        );
    }

    /** Set a canvas up to be drawn on in the board's own units. */
    function start(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
        const context = canvas.getContext("2d");
        if (!context || !view) {
            return null;
        }
        const { frame } = view;
        const scaleX = canvas.width / frame.width;
        const scaleY = canvas.height / frame.height;
        context.setTransform(scaleX, 0, 0, scaleY, -frame.x * scaleX, -frame.y * scaleY);
        return context;
    }

    /** Fill and outline a cell. */
    function paint(
        context: CanvasRenderingContext2D,
        { path, widest }: CanvasCell,
        fill: string,
        line: number,
    ): void {
        context.fillStyle = resolveColor(fill);
        context.lineWidth = Math.min(line, widest);
        context.fill(path);
        context.stroke(path);
    }

    /** The usual outline, in the board's units. */
    const usualLine = (): number => (view ? (LINE_PX * view.frame.width) / view.width : 0);

    function paintEmpty(): void {
        if (!view) {
            return;
        }
        const { frame, width, height, ratio } = view;
        for (const canvas of [element, empty]) {
            // Setting the size also clears the canvas.
            canvas.width = Math.max(1, Math.round(width * ratio));
            canvas.height = Math.max(1, Math.round(height * ratio));
        }
        const context = start(empty);
        if (!context) {
            return;
        }
        outlines ??= outline();
        inView = new Map(
            [...outlines].filter(
                ([, { left, top, right, bottom }]) =>
                    right >= frame.x &&
                    left <= frame.x + frame.width &&
                    bottom >= frame.y &&
                    top <= frame.y + frame.height,
            ),
        );
        context.strokeStyle = EMPTY_LINE;
        const line = usualLine();
        for (const cell of inView.values()) {
            paint(context, cell, cell.fill, line);
        }
    }

    function paintCells(): void {
        const context = start(element);
        if (!context) {
            return;
        }
        context.save();
        context.resetTransform();
        context.clearRect(0, 0, element.width, element.height);
        context.drawImage(empty, 0, 0);
        context.restore();
        context.strokeStyle = LIVE_LINE;
        const line = usualLine();
        for (const [id, state] of Object.entries(cells)) {
            const cell = state === 0 ? undefined : inView.get(id);
            if (cell) {
                paint(context, cell, colors.get(state) ?? "", line);
            }
        }
    }

    function fit(frame: WindowFrame, width: number, height: number): void {
        view = { frame, width, height, ratio: window.devicePixelRatio || 1 };
        paintEmpty();
        paintCells();
    }

    return {
        element,
        fit,
        draw(nextCells, colorOf): void {
            const nextColors = new Map(
                [...new Set(Object.values(nextCells))].map((state) => [state, colorOf(state)]),
            );
            const isShown =
                sameCells(cells, nextCells) &&
                [...nextColors].every(([state, color]) => colors.get(state) === color);
            cells = nextCells;
            colors = nextColors;
            if (view && view.ratio !== (window.devicePixelRatio || 1)) {
                // The window moved to a screen of another density.
                fit(view.frame, view.width, view.height);
            } else if (!isShown) {
                paintCells();
            }
        },
    };
}
