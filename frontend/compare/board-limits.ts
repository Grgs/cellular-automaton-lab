/**
 * How far the view of an enlarged board may go: anywhere that tiles fill it, so
 * that the board's edge never shows.
 *
 * A patch can have any outline, so the board is sampled on a fine grid of points,
 * and a view fits where every point in and just around it is on a tile.
 */

import type { WindowFrame } from "./board-window.js";

export interface ViewLimits {
    /** The height of the widest view. */
    readonly tallest: number;
    /** The view of this size nearest to the asked one that shows no edge. */
    place(frame: WindowFrame): WindowFrame;
    /** Whether there is anywhere to move this view to. */
    hasRoom(frame: WindowFrame): boolean;
}

/** The limits of views of any shape on one board. */
export type BoardLimits = (aspect: number) => ViewLimits;

/** Rounding may put a view that just fits this far over a sample point, in steps. */
const ROUNDING = 1e-6;

/** Limits that allow a view anywhere up to a height, as on a tiling without an edge. */
export function limitlessUpTo(tallest: number): ViewLimits {
    return { tallest, place: (frame) => frame, hasRoom: () => true };
}

/** Keep a window on the board, or the board in the middle of a wider window. */
function clampStart(start: number, length: number, from: number, extent: number): number {
    return length >= extent
        ? from + (extent - length) / 2
        : Math.min(Math.max(start, from), from + extent - length);
}

/** Limits for a board shown whole, rim and all, as a disk is. */
export function limitsAround(whole: WindowFrame, tallest: number): ViewLimits {
    return {
        tallest,
        place: ({ x, y, width, height }) => ({
            x: clampStart(x, width, whole.x, whole.width),
            y: clampStart(y, height, whole.y, whole.height),
            width,
            height,
        }),
        hasRoom: ({ width, height }) => width < whole.width || height < whole.height,
    };
}

/** The starts, in steps from a sample point, of views that reach over `span` steps. */
interface Reach {
    span: number;
    slack: number;
}

/** A view of `length` steps starts at a sample point or up to `slack` past it. */
function reaches(length: number): readonly Reach[] {
    const span = Math.ceil(length - ROUNDING);
    return [
        { span, slack: Math.max(0, span - length) },
        { span: span + 1, slack: 1 },
    ];
}

/** Limits that keep a view on the tiles of a patch of any outline. */
export function createFilledLimits(
    whole: WindowFrame,
    center: { x: number; y: number },
    spacing: number,
    isOnTiling: (x: number, y: number) => boolean,
): BoardLimits {
    const columns = Math.max(1, Math.ceil(whole.width / spacing));
    const rows = Math.max(1, Math.ceil(whole.height / spacing));
    const stepX = whole.width / columns;
    const stepY = whole.height / rows;
    const stride = columns + 2;
    // How many points above and to the left of each one are off the tiling, so that
    // any rectangle of points is checked with four lookups.
    const bare = new Uint32Array(stride * (rows + 2));
    for (let row = 0; row <= rows; row += 1) {
        let inRow = 0;
        for (let column = 0; column <= columns; column += 1) {
            inRow += isOnTiling(whole.x + column * stepX, whole.y + row * stepY) ? 0 : 1;
            bare[(row + 1) * stride + column + 1] = (bare[row * stride + column + 1] ?? 0) + inRow;
        }
    }

    function isFilled(column: number, row: number, across: number, down: number): boolean {
        if (column < 0 || row < 0 || column + across > columns || row + down > rows) {
            return false;
        }
        const top = row * stride + column;
        const bottom = top + (down + 1) * stride;
        const right = across + 1;
        return (
            (bare[bottom + right] ?? 0) - (bare[bottom] ?? 0) ===
            (bare[top + right] ?? 0) - (bare[top] ?? 0)
        );
    }

    function fits({ x, y, width, height }: WindowFrame): boolean {
        const left = (x - whole.x) / stepX;
        const top = (y - whole.y) / stepY;
        const column = Math.floor(left + ROUNDING);
        const row = Math.floor(top + ROUNDING);
        return isFilled(
            column,
            row,
            Math.ceil(left + width / stepX - ROUNDING) - column,
            Math.ceil(top + height / stepY - ROUNDING) - row,
        );
    }

    function nearest(frame: WindowFrame): WindowFrame | null {
        const left = (frame.x - whole.x) / stepX;
        const top = (frame.y - whole.y) / stepY;
        let best: { x: number; y: number } | null = null;
        let shortest = Infinity;
        for (const across of reaches(frame.width / stepX)) {
            for (const down of reaches(frame.height / stepY)) {
                for (let row = 0; row + down.span <= rows; row += 1) {
                    const y = Math.min(Math.max(top, row), row + down.slack);
                    const offY = ((y - top) * stepY) ** 2;
                    if (offY >= shortest) {
                        continue;
                    }
                    for (let column = 0; column + across.span <= columns; column += 1) {
                        const x = Math.min(Math.max(left, column), column + across.slack);
                        const distance = ((x - left) * stepX) ** 2 + offY;
                        if (distance < shortest && isFilled(column, row, across.span, down.span)) {
                            shortest = distance;
                            best = { x, y };
                        }
                    }
                }
            }
        }
        return best && { ...frame, x: whole.x + best.x * stepX, y: whole.y + best.y * stepY };
    }

    function place(frame: WindowFrame): WindowFrame {
        if (fits(frame)) {
            return frame;
        }
        // A patch too thin for this view keeps its middle, bare corners and all.
        return (
            nearest(frame) ?? {
                ...frame,
                x: center.x - frame.width / 2,
                y: center.y - frame.height / 2,
            }
        );
    }

    function fitsSomewhere(width: number, height: number): boolean {
        const across = Math.ceil(width / stepX - ROUNDING);
        const down = Math.ceil(height / stepY - ROUNDING);
        for (let row = 0; row + down <= rows; row += 1) {
            for (let column = 0; column + across <= columns; column += 1) {
                if (isFilled(column, row, across, down)) {
                    return true;
                }
            }
        }
        return false;
    }

    function tallestFor(aspect: number): number {
        let filled = 0;
        let tooTall = Math.min(whole.height, whole.width / aspect) * (1 + ROUNDING);
        for (let round = 0; round < 12; round += 1) {
            const middle = (filled + tooTall) / 2;
            if (fitsSomewhere(middle * aspect, middle)) {
                filled = middle;
            } else {
                tooTall = middle;
            }
        }
        return filled;
    }

    function hasRoom(frame: WindowFrame): boolean {
        return [
            [2, 0],
            [-2, 0],
            [0, 2],
            [0, -2],
        ].some(([right = 0, down = 0]) => {
            const { x, y } = place({
                ...frame,
                x: frame.x + right * spacing,
                y: frame.y + down * spacing,
            });
            return Math.hypot(x - frame.x, y - frame.y) > spacing;
        });
    }

    const tallest = new Map<string, number>();
    return (aspect) => {
        const key = aspect.toFixed(2);
        const height = tallest.get(key) ?? tallestFor(aspect);
        tallest.set(key, height);
        return { tallest: height, place, hasRoom };
    };
}
