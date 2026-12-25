/**
 * What part of the enlarged board is on screen. It starts as the wall's own
 * window; zooming and moving change it until it is reset.
 */

import type { ViewLimits } from "./board-limits.js";
import type { WindowFrame } from "./board-window.js";

/** The closest zoom, as a share of the starting window. */
const CLOSEST = 1 / 8;
/** How much of the starting window to try, and how far it may be from its middle. */
const START_SHARES = [1, 0.96, 0.92, 0.88, 0.84];
const START_DRIFT = 0.04;
/** The space around a part that is brought into view, as a share of its size. */
const MARGIN = 0.1;

export interface BoardCamera {
    /** The frame to show, given the starting window and how far the view may go. */
    frame(home: WindowFrame, limits: ViewLimits): WindowFrame;
    /** Show `factor` times as much, keeping a point of the board where it is. */
    zoom(factor: number, around?: { x: number; y: number }): void;
    /** Move by a distance on the board. */
    move(dx: number, dy: number): void;
    /** Zoom out as far as the view may go. */
    showAll(): void;
    /** Fit a part of the board, as far as the view may go. */
    reveal(part: WindowFrame): void;
    /** Back to the starting window. */
    reset(): void;
    isHome(): boolean;
}

/** A window of this height and the same shape, with the same middle. */
function resized({ x, y, width, height }: WindowFrame, next: number): WindowFrame {
    const nextWidth = (width * next) / height;
    return {
        x: x + (width - nextWidth) / 2,
        y: y + (height - next) / 2,
        width: nextWidth,
        height: next,
    };
}

/** The starting window on the tiles, closed in a little if it would leave its middle. */
function startOn(home: WindowFrame, limits: ViewLimits): WindowFrame {
    const height = Math.min(home.height, limits.tallest);
    for (const share of START_SHARES) {
        const wanted = resized(home, height * share);
        const placed = limits.place(wanted);
        const moved = Math.hypot(placed.x - wanted.x, placed.y - wanted.y);
        if (moved <= height * START_DRIFT) {
            return placed;
        }
    }
    return limits.place(resized(home, height));
}

export function createBoardCamera(): BoardCamera {
    // Null while the board shows its starting window.
    let shown: WindowFrame | null = null;
    let latest: WindowFrame | null = null;
    let heights = { least: 0, most: Infinity };
    /** What to fit next time: everything, or a part of the board. */
    let wanted: "all" | WindowFrame | null = null;

    return {
        frame(home, limits): WindowFrame {
            // The wall may show a thin patch with bare corners; here the view stays on its tiles.
            const start = startOn(home, limits);
            heights = { least: start.height * CLOSEST, most: limits.tallest };
            if (wanted === "all") {
                shown = resized(latest ?? start, heights.most);
            } else if (wanted) {
                const { width, height } = wanted;
                const fitted = Math.max(height, (width * home.height) / home.width);
                shown = resized(wanted, Math.max(fitted * (1 + 2 * MARGIN), start.height));
            }
            wanted = null;
            if (!shown) {
                latest = start;
                return start;
            }
            // Keep the zoom and the middle when the board's tile changes shape.
            const height = Math.min(Math.max(shown.height, heights.least), heights.most);
            const width = (height * home.width) / home.height;
            shown = limits.place({
                x: shown.x + (shown.width - width) / 2,
                y: shown.y + (shown.height - height) / 2,
                width,
                height,
            });
            latest = shown;
            return shown;
        },
        zoom(factor, around): void {
            if (!latest) {
                return;
            }
            const height = Math.min(Math.max(latest.height * factor, heights.least), heights.most);
            const scale = height / latest.height;
            const x = around?.x ?? latest.x + latest.width / 2;
            const y = around?.y ?? latest.y + latest.height / 2;
            shown = {
                x: x - (x - latest.x) * scale,
                y: y - (y - latest.y) * scale,
                width: latest.width * scale,
                height,
            };
            latest = shown;
        },
        move(dx, dy): void {
            if (latest) {
                shown = { ...latest, x: latest.x + dx, y: latest.y + dy };
                latest = shown;
            }
        },
        showAll(): void {
            wanted = "all";
        },
        reveal(part): void {
            wanted = part;
        },
        reset(): void {
            shown = null;
            wanted = null;
        },
        isHome: () => shown === null && wanted === null,
    };
}
