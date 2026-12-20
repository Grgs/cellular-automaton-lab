/**
 * Hash-route helpers for the app's destinations.
 *
 * The URL hash is an `&`-separated slot space shared with run links
 * (`run=v1.…`) and board share links (`share=v1.…`). A bare hash is the
 * comparison wall. `/lab&focus=<geometry>` is the wall with that board enlarged
 * for editing, and a board share link opens the same way. Two more segments are
 * only read, never written by the wall: `/compare`, an older name for the wall,
 * and `/editor`, the earlier single-board editor. Using the hash (not the path)
 * keeps all of this working in the standalone, server-less build.
 */

const COMPARE_ROUTE_SEGMENT = "/compare";
const LAB_ROUTE_SEGMENT = "/lab";
const EDITOR_ROUTE_SEGMENT = "/editor";
const ROUTE_SEGMENTS = [COMPARE_ROUTE_SEGMENT, LAB_ROUTE_SEGMENT, EDITOR_ROUTE_SEGMENT];
const FOCUS_SLOT_PREFIX = "focus=";
const SHARE_SLOT_PREFIX = "share=";

/** What a hash can resolve to: the wall, the wall with a board enlarged, or the old editor. */
export type ShellRoute = "wall" | "lab" | "editor";

function splitHash(hash: string): string[] {
    const trimmed = hash.startsWith("#") ? hash.slice(1) : hash;
    if (!trimmed) {
        return [];
    }
    return trimmed.split("&").filter((segment) => segment.length > 0);
}

function joinHash(segments: string[]): string {
    return segments.length > 0 ? `#${segments.join("&")}` : "";
}

function withRoute(hash: string, route: string | null): string {
    const slots = splitHash(hash).filter((segment) => !ROUTE_SEGMENTS.includes(segment));
    return joinHash(route === null ? slots : [route, ...slots]);
}

/** The focused board's geometry key, when the hash addresses speaker view. */
export function readFocusFromHash(hash: string): string | null {
    const segment = splitHash(hash).find((slot) => slot.startsWith(FOCUS_SLOT_PREFIX));
    if (!segment) {
        return null;
    }
    const value = segment.slice(FOCUS_SLOT_PREFIX.length);
    try {
        return decodeURIComponent(value) || null;
    } catch {
        return value || null;
    }
}

/** The wall with one board enlarged; other slots stay. */
export function hashForBoard(hash: string, geometry: string): string {
    const slots = splitHash(withRoute(hash, null)).filter(
        (slot) => !slot.startsWith(FOCUS_SLOT_PREFIX),
    );
    return joinHash([
        LAB_ROUTE_SEGMENT,
        `${FOCUS_SLOT_PREFIX}${encodeURIComponent(geometry)}`,
        ...slots,
    ]);
}

/** The same address without naming a board. */
export function withoutFocus(hash: string): string {
    return joinHash(splitHash(hash).filter((slot) => !slot.startsWith(FOCUS_SLOT_PREFIX)));
}

/** The Lab without saying which board; the wall picks one. */
export function hashForLab(hash: string): string {
    return withRoute(hash, LAB_ROUTE_SEGMENT);
}

/** The whole wall. A shared board only means something while it is enlarged. */
export function hashForGallery(hash: string): string {
    const slots = splitHash(hash).filter(
        (slot) =>
            slot !== LAB_ROUTE_SEGMENT &&
            slot !== EDITOR_ROUTE_SEGMENT &&
            !slot.startsWith(SHARE_SLOT_PREFIX) &&
            !slot.startsWith(FOCUS_SLOT_PREFIX),
    );
    return joinHash(slots);
}

/** The earlier editor, which keeps its own board in the share slot. */
export function hashForEditor(hash: string): string {
    return withRoute(hash, EDITOR_ROUTE_SEGMENT);
}

/** Resolve which destination a hash addresses. The wall is the default. */
export function resolveShellRoute(hash: string): ShellRoute {
    const segments = splitHash(hash);
    if (segments.includes(EDITOR_ROUTE_SEGMENT)) {
        return "editor";
    }
    if (
        segments.includes(LAB_ROUTE_SEGMENT) ||
        segments.some((segment) => segment.startsWith(FOCUS_SLOT_PREFIX))
    ) {
        return "lab";
    }
    const hasSharedBoard = segments.some((segment) => segment.startsWith(SHARE_SLOT_PREFIX));
    return hasSharedBoard && !segments.includes(COMPARE_ROUTE_SEGMENT) ? "lab" : "wall";
}
