/**
 * What part of the enlarged board is on screen. It starts as the wall's own
 * window; zooming and moving change it until it is reset.
 */

import type { WindowFrame } from "./board-window.js";

/** The closest zoom, as a share of the starting window. */
const CLOSEST = 1 / 8;

export interface BoardCamera {
    /** The frame to show, given the starting window and the board's full extent. */
    frame(home: WindowFrame, whole: WindowFrame): WindowFrame;
    /** Show `factor` times as much, keeping a point of the board where it is. */
    zoom(factor: number, around?: { x: number; y: number }): void;
    /** Move by a distance on the board. */
    move(dx: number, dy: number): void;
    /** Fit the whole board. */
    showAll(): void;
    /** Back to the starting window. */
    reset(): void;
    isHome(): boolean;
}

function sameShape(whole: WindowFrame, home: WindowFrame): WindowFrame {
    const aspect = home.width / home.height;
    const height = Math.max(whole.height, whole.width / aspect);
    const width = height * aspect;
    return {
        x: whole.x + (whole.width - width) / 2,
        y: whole.y + (whole.height - height) / 2,
        width,
        height,
    };
}

/** Keep a window on the board, or the board in the middle of a wider window. */
function clampStart(start: number, length: number, from: number, extent: number): number {
    return length >= extent
        ? from + (extent - length) / 2
        : Math.min(Math.max(start, from), from + extent - length);
}

export function createBoardCamera(): BoardCamera {
    // Null while the board shows its starting window.
    let shown: WindowFrame | null = null;
    let latest: WindowFrame | null = null;
    let heights = { least: 0, most: Infinity };
    let wantsAll = false;

    return {
        frame(home, whole): WindowFrame {
            const all = sameShape(whole, home);
            if (wantsAll) {
                shown = all;
                wantsAll = false;
            }
            heights = {
                least: home.height * CLOSEST,
                most: Math.max(all.height, home.height),
            };
            if (!shown) {
                latest = home;
                return home;
            }
            // Keep the zoom and the middle when the board's tile changes shape.
            const height = Math.min(Math.max(shown.height, heights.least), heights.most);
            const width = (height * home.width) / home.height;
            const x = shown.x + (shown.width - width) / 2;
            const y = shown.y + (shown.height - height) / 2;
            shown = {
                x: clampStart(x, width, whole.x, whole.width),
                y: clampStart(y, height, whole.y, whole.height),
                width,
                height,
            };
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
            wantsAll = true;
        },
        reset(): void {
            shown = null;
            wantsAll = false;
        },
        isHome: () => shown === null && !wantsAll,
    };
}
