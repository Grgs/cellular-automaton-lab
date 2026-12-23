/**
 * Scrolling through the walls: one page per gesture, however long a wheel or
 * trackpad goes on sending events, and a sideways swipe on the caption.
 */

/** Movement that counts as meant, in pixels. */
const TURN_DISTANCE = 50;
/** A pause this long ends a gesture; a trackpad's glide has none. */
const GESTURE_GAP_MS = 200;
const LINE_PX = 20;

export type PageTurn = 1 | -1;

export interface WallPagingOptions {
    /** Where the wheel turns pages. */
    area: HTMLElement;
    /** Where a finger does; on the boards it draws. */
    swipeArea: HTMLElement;
    /** The list of boards, which scrolls to its end before the page turns. */
    boardsSelector: string;
    /** Parts of the area that keep the wheel to themselves. */
    ignoreSelector: string;
    isEnabled(): boolean;
    onTurn(by: PageTurn): void;
}

/** Whether something under the pointer has a use for this scroll. */
function scrollsItself(target: Element, by: PageTurn, options: WallPagingOptions): boolean {
    if (target.closest(options.ignoreSelector)) {
        return true;
    }
    const boards = target.closest(options.boardsSelector);
    if (!boards) {
        return false;
    }
    const room =
        by === 1 ? boards.scrollHeight - boards.clientHeight - boards.scrollTop : boards.scrollTop;
    return room > 1;
}

/** Returns what stops listening. */
export function bindWallPaging(options: WallPagingOptions): () => void {
    const listeners = new AbortController();
    const { signal } = listeners;
    let travelled = 0;
    let lastAt = -Infinity;
    /** This gesture has done its work; the rest of it is ignored. */
    let spent = false;

    options.area.addEventListener(
        "wheel",
        (event) => {
            const isSideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
            if (event.ctrlKey || event.shiftKey || isSideways || event.deltaY === 0) {
                return;
            }
            if (event.timeStamp - lastAt > GESTURE_GAP_MS) {
                travelled = 0;
                spent = false;
            }
            lastAt = event.timeStamp;
            if (spent || !options.isEnabled() || !(event.target instanceof Element)) {
                return;
            }
            const by = event.deltaY > 0 ? 1 : -1;
            if (scrollsItself(event.target, by, options)) {
                // Arriving at the last board should not also turn the page.
                spent = true;
                return;
            }
            const isPixels = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL;
            const distance = event.deltaY * (isPixels ? 1 : LINE_PX);
            travelled = Math.sign(travelled) === -by ? distance : travelled + distance;
            if (Math.abs(travelled) >= TURN_DISTANCE) {
                spent = true;
                options.onTurn(by);
            }
        },
        { passive: true, signal },
    );

    let start: { x: number; y: number } | null = null;
    options.swipeArea.addEventListener(
        "touchstart",
        ({ touches, target }) => {
            const [touch] = touches;
            const isIgnored = target instanceof Element && target.closest(options.ignoreSelector);
            start =
                touch && touches.length === 1 && !isIgnored
                    ? { x: touch.clientX, y: touch.clientY }
                    : null;
        },
        { passive: true, signal },
    );
    options.swipeArea.addEventListener(
        "touchend",
        ({ changedTouches: [touch] }) => {
            if (!start || !touch) {
                return;
            }
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            start = null;
            if (
                Math.abs(dx) >= TURN_DISTANCE &&
                Math.abs(dx) > Math.abs(dy) * 1.5 &&
                options.isEnabled()
            ) {
                options.onTurn(dx < 0 ? 1 : -1);
            }
        },
        { passive: true, signal },
    );

    return () => listeners.abort();
}
