/**
 * The wall as this tab last showed it, so that refreshing the page keeps an
 * unsaved wall and its drawings. It lives in session storage: each tab keeps its
 * own, and a new visit still opens on the featured wall.
 */

import { validateRunConfig, type CompareRunConfig } from "./compare-run-link.js";
import type { BoardEdit } from "./board-timeline.js";
import { LAST_GENERATION } from "./filmstrip-player.js";

const STORAGE_KEY = "cellular-automaton-lab.wall-session.v1";

export interface WallSession {
    /** The run or board link in the address, which a newer link there overrules. */
    link: string | null;
    config: CompareRunConfig;
    generation: number;
    speed: number;
    /** What was drawn on the boards that run on their own, by geometry. */
    drawings: Readonly<Record<string, readonly BoardEdit[]>>;
    /** The enlarged board, when it is shown without its edge. */
    endless: string | null;
    /** The user's own wall, while a featured one is shown. */
    ownWall: CompareRunConfig | null;
}

function sessionStore(): Storage | null {
    try {
        return window.sessionStorage;
    } catch {
        return null;
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGeneration(value: unknown): value is number {
    return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= LAST_GENERATION;
}

function isBoardEdit(value: unknown): value is BoardEdit {
    return (
        isRecord(value) &&
        isGeneration(value.generation) &&
        isRecord(value.cells) &&
        Object.values(value.cells).every(Number.isInteger)
    );
}

function isDrawing(entry: [string, unknown]): entry is [string, BoardEdit[]] {
    return Array.isArray(entry[1]) && entry[1].length > 0 && entry[1].every(isBoardEdit);
}

/** Remember the wall for a refresh; null forgets it. */
export function writeWallSession(session: WallSession | null): void {
    const store = sessionStore();
    try {
        store?.removeItem(STORAGE_KEY);
        if (session) {
            store?.setItem(STORAGE_KEY, JSON.stringify(session));
        }
    } catch {
        // Out of room: the wall without its drawings is better than neither.
        if (session && Object.keys(session.drawings).length > 0) {
            writeWallSession({ ...session, drawings: {} });
        }
    }
}

/** The wall to put back, unless the address holds a link that did not lead to it. */
export function readWallSession(link: string | null): WallSession | null {
    try {
        const saved: unknown = JSON.parse(sessionStore()?.getItem(STORAGE_KEY) ?? "null");
        if (!isRecord(saved) || (link !== null && link !== saved.link)) {
            return null;
        }
        const drawings = isRecord(saved.drawings) ? saved.drawings : {};
        return {
            link,
            config: validateRunConfig(saved.config),
            generation: isGeneration(saved.generation) ? saved.generation : 0,
            speed: Number(saved.speed) || 1,
            drawings: Object.fromEntries(Object.entries(drawings).filter(isDrawing)),
            endless: typeof saved.endless === "string" ? saved.endless : null,
            ownWall: saved.ownWall ? validateRunConfig(saved.ownWall) : null,
        };
    } catch {
        // Written by another version, or not readable at all.
        return null;
    }
}
