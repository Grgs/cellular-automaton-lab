/** Which focused elements own their keystrokes instead of the wall's shortcuts. */

/** Buttons, links, fields, and custom keyboard widgets: they consume Space and arrows. */
export function isInteractiveShortcutTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    if (target.isContentEditable) {
        return true;
    }
    return Boolean(
        target.closest(
            "button, a[href], input, select, textarea, summary, " +
                '[tabindex]:not([tabindex="-1"])',
        ),
    );
}

/**
 * A button on or around the wall: just pressed, it keeps the focus, but it has no
 * use for End. In a side panel or among all tilings, End scrolls the list instead.
 */
export function isWallButtonTarget(target: EventTarget | null): boolean {
    return (
        target instanceof HTMLElement &&
        target.closest("button, summary") !== null &&
        target.closest("aside, .compare-atlas") === null
    );
}

/** Text-editing surfaces: they keep their native undo and redo. */
export function isEditableShortcutTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    return (
        target.isContentEditable ||
        target.closest("[contenteditable]:not([contenteditable='false'])") !== null ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
    );
}
