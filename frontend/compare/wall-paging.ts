/**
 * Scrolling through the walls: one page per gesture, however long a wheel or
 * trackpad goes on sending events, a swipe up or down, and a sideways swipe on
 * the caption.
 */

/** Movement that counts as meant, in pixels. */
const TURN_DISTANCE = 50;
/** A pause this long ends a gesture; a trackpad's glide has none. */
const GESTURE_GAP_MS = 200;
const LINE_PX = 20;
/** How far a finger goes before its direction counts, in pixels. */
const SWIPE_START = 10;

export type PageTurn = 1 | -1;

export interface WallPagingOptions {
    /** Where the wheel turns pages, and a finger moving up or down. */
    area: HTMLElement;
    /** Where a finger moving sideways does too; on the boards it draws. */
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

    let swipe: {
        x: number;
        y: number;
        target: Element;
        /** The way it set off, which is also what the browser goes by. */
        axis: "x" | "y" | null;
        /** Where the boards had room to scroll, before this swipe moved them. */
        scrolls: PageTurn[];
    } | null = null;
    options.area.addEventListener(
        "touchstart",
        ({ touches, target }) => {
            const [touch] = touches;
            swipe =
                touch &&
                touches.length === 1 &&
                target instanceof Element &&
                !target.closest(options.ignoreSelector)
                    ? {
                          x: touch.clientX,
                          y: touch.clientY,
                          target,
                          axis: null,
                          scrolls: ([1, -1] as const).filter((by) =>
                              scrollsItself(target, by, options),
                          ),
                      }
                    : null;
        },
        { passive: true, signal },
    );
    options.area.addEventListener(
        "touchmove",
        ({ touches: [touch] }) => {
            if (!swipe || swipe.axis || !touch) {
                return;
            }
            const dx = Math.abs(touch.clientX - swipe.x);
            const dy = Math.abs(touch.clientY - swipe.y);
            if (Math.max(dx, dy) >= SWIPE_START) {
                swipe.axis = dx > dy ? "x" : "y";
            }
        },
        { passive: true, signal },
    );
    options.area.addEventListener(
        "touchend",
        ({ changedTouches: [touch] }) => {
            const ended = swipe;
            swipe = null;
            if (!ended?.axis || !touch || !options.isEnabled()) {
                return;
            }
            const dx = touch.clientX - ended.x;
            const dy = touch.clientY - ended.y;
            const isSideways = ended.axis === "x";
            const [along, across] = isSideways ? [dx, dy] : [dy, dx];
            if (Math.abs(along) < TURN_DISTANCE || Math.abs(along) <= Math.abs(across) * 1.5) {
                return;
            }
            const by = along < 0 ? 1 : -1;
            if (
                isSideways ? options.swipeArea.contains(ended.target) : !ended.scrolls.includes(by)
            ) {
                options.onTurn(by);
            }
        },
        { passive: true, signal },
    );

    return () => listeners.abort();
}
