/** Undo and redo for wall membership: the snackbar, the shortcuts, and the busy guard. */

import { element as el } from "./compare-dom.js";
import { isEditableShortcutTarget } from "./compare-shortcut-targets.js";
import {
    createCompareWallHistory,
    type CompareWallHistoryEntry,
    type CompareWallSnapshot,
} from "./compare-wall-history.js";

/** The message covers part of the wall, so it leaves. The shortcuts still undo. */
const OFFER_MS = 15_000;

export interface CompareHistoryControlsOptions {
    /** The wall on screen, or null when there is none. */
    capture(): CompareWallSnapshot | null;
    /**
     * Put a recorded wall back on screen. Resolves to true when it was fully
     * installed; check `isCurrent()` after every await, since the history can
     * be cleared underneath a restore.
     */
    restore(snapshot: CompareWallSnapshot, isCurrent: () => boolean): Promise<boolean>;
    /** A restore finished, or was abandoned because the history was cleared. */
    onRestoreEnd(result: { abandoned: boolean }): void;
}

export interface CompareHistoryControls {
    element: HTMLElement;
    /** Changes whenever the history is cleared, so late results can tell. */
    epoch(): number;
    record(entry: CompareWallHistoryEntry): void;
    /**
     * A painting is now the latest change, so it is undone first. A new one leaves
     * nothing to redo; undoing or redoing one does not.
     */
    notePainting(byHistory: boolean): void;
    /** Forget everything: called before any edit the history cannot express. */
    clear(): void;
    /** Handle an undo/redo shortcut; true when consumed. */
    handleKey(event: KeyboardEvent): boolean;
    /** Which way an undo/redo shortcut points; null when it is not one for the wall. */
    shortcutDirection(event: KeyboardEvent): HistoryDirection | null;
}

export type HistoryDirection = "undo" | "redo";

export function createCompareHistoryControls(
    options: CompareHistoryControlsOptions,
): CompareHistoryControls {
    const history = createCompareWallHistory({ limit: 20 });
    let epoch = 0;
    let restoreRevision = 0;
    let restoring = false;
    let offered: HistoryDirection = "undo";

    const message = el("span", { class: "compare-history-message" });
    const action = el("button", {
        class: "compare-history-action",
        type: "button",
        textContent: "Undo",
    });
    const snackbar = el(
        "div",
        {
            class: "compare-history-snackbar",
            role: "status",
            "aria-live": "polite",
            "aria-atomic": "true",
            hidden: true,
        },
        [message, action],
    );

    let offerTimer = 0;
    function leaveLater(): void {
        window.clearTimeout(offerTimer);
        offerTimer = window.setTimeout(() => {
            if (action.disabled || snackbar.matches(":hover, :focus-within")) {
                leaveLater();
            } else {
                snackbar.hidden = true;
            }
        }, OFFER_MS);
    }

    function offer(text: string, direction: HistoryDirection): void {
        offered = direction;
        message.textContent = text;
        action.textContent = direction === "undo" ? "Undo" : "Redo";
        action.disabled = false;
        snackbar.hidden = false;
        leaveLater();
    }

    async function restore(snapshot: CompareWallSnapshot): Promise<boolean> {
        const revision = ++restoreRevision;
        const isCurrent = (): boolean => revision === restoreRevision;
        restoring = true;
        action.disabled = true;
        try {
            return await options.restore(snapshot, isCurrent);
        } finally {
            if (isCurrent()) {
                restoring = false;
                options.onRestoreEnd({ abandoned: false });
                action.disabled = false;
            }
        }
    }

    async function run(direction: HistoryDirection): Promise<void> {
        const undoing = direction === "undo";
        const entry = restoring ? null : undoing ? history.undo(options.capture()) : history.redo();
        if (!entry) {
            return;
        }
        if (await restore(undoing ? entry.before : entry.after)) {
            offer(
                `${undoing ? "Undid" : "Redid"} ${entry.label.toLowerCase()}.`,
                undoing ? "redo" : "undo",
            );
        } else if (undoing) {
            history.redo();
        } else {
            history.undo();
        }
    }

    function shortcutDirection(event: KeyboardEvent): HistoryDirection | null {
        if (
            event.defaultPrevented ||
            event.altKey ||
            !(event.ctrlKey || event.metaKey) ||
            isEditableShortcutTarget(event.target)
        ) {
            return null;
        }
        const key = event.key.toLowerCase();
        if (key === "z") {
            return event.shiftKey ? "redo" : "undo";
        }
        return key === "y" ? "redo" : null;
    }

    action.addEventListener("click", () => void run(offered));

    return {
        element: snackbar,
        epoch: () => epoch,
        record(entry): void {
            history.record(entry);
            offer(`${entry.label}.`, "undo");
        },
        notePainting(byHistory): void {
            if (!byHistory) {
                history.dropRedo();
            }
            snackbar.hidden = true;
        },
        clear(): void {
            epoch += 1;
            if (restoring) {
                restoreRevision += 1;
                restoring = false;
                options.onRestoreEnd({ abandoned: true });
            }
            history.clear();
            snackbar.hidden = true;
            action.disabled = false;
        },
        handleKey(event): boolean {
            const direction = shortcutDirection(event);
            const { canUndo, canRedo } = history.getState();
            if (!direction || restoring || !(direction === "undo" ? canUndo : canRedo)) {
                return false;
            }
            void run(direction);
            return true;
        },
        shortcutDirection,
    };
}
