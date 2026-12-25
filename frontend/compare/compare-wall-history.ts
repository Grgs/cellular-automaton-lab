import type { SeedFilmstripResult } from "../types/domain.js";
import type { CompareRunConfig } from "./compare-run-link.js";
import type { WallDrawings } from "./compare-wall-painting.js";

export type CompareWallHistoryOperation = "add" | "remove" | "replace" | "apply" | "open" | "rule";

/** A wall, with its drawings: those before it can still be undone, those after it redone. */
export interface CompareWallSnapshot extends WallDrawings {
    readonly configuration: CompareRunConfig;
    readonly orderedBoards: readonly string[];
    readonly filmstrip: SeedFilmstripResult;
    readonly resultKey: string;
    readonly selectedBoard: string | null;
    readonly focusedBoard: string | null;
    readonly frameIndex: number;
    readonly playing: boolean;
}

export interface CompareWallHistoryEntry {
    readonly operation: CompareWallHistoryOperation;
    readonly label: string;
    readonly before: CompareWallSnapshot;
    readonly after: CompareWallSnapshot;
}

export interface CompareWallHistoryState {
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly undoLabel: string | null;
    readonly redoLabel: string | null;
}

export interface CompareWallHistoryController {
    record(entry: CompareWallHistoryEntry): void;
    /**
     * Pass the wall being left, so that a redo returns to it with what was drawn
     * there since. It counts only if it is the wall that this entry led to.
     */
    undo(left?: CompareWallSnapshot | null): CompareWallHistoryEntry | null;
    redo(): CompareWallHistoryEntry | null;
    /** Forget what could be redone, after a newer change of another kind. */
    dropRedo(): void;
    clear(): void;
    getState(): CompareWallHistoryState;
    subscribe(listener: (state: CompareWallHistoryState) => void): () => void;
}

interface CompareWallHistoryOptions {
    limit?: number;
}

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
    if (value === null || typeof value !== "object") {
        return value;
    }
    const object = value as object;
    if (seen.has(object)) {
        return value;
    }
    seen.add(object);
    for (const child of Object.values(object)) {
        deepFreeze(child, seen);
    }
    return Object.freeze(value);
}

function immutableCopy<T>(value: T): T {
    return deepFreeze(structuredClone(value));
}

export function createCompareWallSnapshot(snapshot: CompareWallSnapshot): CompareWallSnapshot {
    // Paintings are immutable already, and cannot be cloned or frozen.
    const { paintings, undoable, redoable, ...rest } = snapshot;
    return Object.freeze({ ...immutableCopy(rest), paintings, undoable, redoable });
}

/** A new change leaves nothing to redo on either side of it. */
function immutableEntry(entry: CompareWallHistoryEntry): CompareWallHistoryEntry {
    return Object.freeze({
        operation: entry.operation,
        label: entry.label,
        before: createCompareWallSnapshot({ ...entry.before, redoable: [] }),
        after: createCompareWallSnapshot({ ...entry.after, redoable: [] }),
    });
}

/** The entry, leading to the drawings on `left` if that is the same wall. */
function withDrawings(
    entry: CompareWallHistoryEntry,
    left: CompareWallSnapshot | null | undefined,
): CompareWallHistoryEntry {
    if (!left || left.resultKey !== entry.after.resultKey) {
        return entry;
    }
    const { paintings, undoable, redoable } = left;
    const after = Object.freeze({ ...entry.after, paintings, undoable, redoable });
    return Object.freeze({ ...entry, after });
}

export function createCompareWallHistory(
    options: CompareWallHistoryOptions = {},
): CompareWallHistoryController {
    const limit = Math.max(1, Math.trunc(options.limit ?? 20));
    let undoEntries: CompareWallHistoryEntry[] = [];
    let redoEntries: CompareWallHistoryEntry[] = [];
    const listeners = new Set<(state: CompareWallHistoryState) => void>();

    function state(): CompareWallHistoryState {
        return Object.freeze({
            canUndo: undoEntries.length > 0,
            canRedo: redoEntries.length > 0,
            undoLabel: undoEntries.at(-1)?.label ?? null,
            redoLabel: redoEntries.at(-1)?.label ?? null,
        });
    }

    function emit(): void {
        const snapshot = state();
        listeners.forEach((listener) => listener(snapshot));
    }

    return {
        record(entry): void {
            undoEntries = [...undoEntries, immutableEntry(entry)].slice(-limit);
            redoEntries = [];
            emit();
        },
        undo(left): CompareWallHistoryEntry | null {
            const entry = undoEntries.at(-1) ?? null;
            if (!entry) {
                return null;
            }
            undoEntries = undoEntries.slice(0, -1);
            redoEntries = [...redoEntries, withDrawings(entry, left)];
            emit();
            return entry;
        },
        redo(): CompareWallHistoryEntry | null {
            const entry = redoEntries.at(-1) ?? null;
            if (!entry) {
                return null;
            }
            redoEntries = redoEntries.slice(0, -1);
            undoEntries = [...undoEntries, entry].slice(-limit);
            emit();
            return entry;
        },
        dropRedo(): void {
            if (redoEntries.length > 0) {
                redoEntries = [];
                emit();
            }
        },
        clear(): void {
            if (undoEntries.length === 0 && redoEntries.length === 0) {
                return;
            }
            undoEntries = [];
            redoEntries = [];
            emit();
        },
        getState: state,
        subscribe(listener): () => void {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}
