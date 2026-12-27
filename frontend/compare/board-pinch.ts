/**
 * Two fingers on the enlarged board: how far they spread and moved together
 * since the last event. The caller turns that into zooming and moving.
 */

interface Point {
    readonly x: number;
    readonly y: number;
}

export interface PinchStep {
    /** The middle of the two fingers, before and now, in page pixels. */
    from: Point;
    to: Point;
    /** How much more, or less, of the board to show. */
    factor: number;
}

export interface BoardPinch {
    /** A finger went down. True when it makes two, so the first is no longer drawing. */
    press(event: PointerEvent): boolean;
    /** What a finger's movement changes; null while there are not two. */
    move(event: PointerEvent): PinchStep | null;
    release(event: PointerEvent): void;
    reset(): void;
}

/** Fingers cannot be closer than this, which keeps the zoom from jumping. */
const LEAST_SPREAD = 20;

export function createBoardPinch(): BoardPinch {
    const fingers = new Map<number, Point>();

    /** A third finger does nothing. */
    function pair(): { middle: Point; spread: number } | null {
        const [a, b] = fingers.values();
        return a && b
            ? {
                  middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
                  spread: Math.max(LEAST_SPREAD, Math.hypot(a.x - b.x, a.y - b.y)),
              }
            : null;
    }

    return {
        press(event): boolean {
            if (event.pointerType !== "touch") {
                return false;
            }
            if (event.isPrimary) {
                // The only finger there is. One lifted off a board that went away is not reported.
                fingers.clear();
            }
            fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            return fingers.size > 1;
        },
        move(event): PinchStep | null {
            if (!fingers.has(event.pointerId)) {
                return null;
            }
            const before = pair();
            fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const now = pair();
            return before && now
                ? { from: before.middle, to: now.middle, factor: before.spread / now.spread }
                : null;
        },
        release(event): void {
            fingers.delete(event.pointerId);
        },
        reset: () => fingers.clear(),
    };
}
