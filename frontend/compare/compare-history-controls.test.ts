import { afterEach, expect, it, vi } from "vitest";

import { createCompareHistoryControls } from "./compare-history-controls.js";
import type { CompareWallSnapshot } from "./compare-wall-history.js";

afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

it("takes the undo message away after a while, unless it is in use", async () => {
    vi.useFakeTimers();
    const restore = vi.fn(async () => true);
    const controls = createCompareHistoryControls({
        capture: () => null,
        restore,
        onRestoreEnd: () => {},
    });
    document.body.append(controls.element);
    const snapshot = {} as CompareWallSnapshot;
    controls.record({
        operation: "remove",
        label: "Remove Hat",
        before: snapshot,
        after: snapshot,
    });
    const undo = controls.element.querySelector("button")!;
    expect(controls.element.hidden).toBe(false);

    undo.focus();
    vi.advanceTimersByTime(60_000);
    expect(controls.element.hidden).toBe(false);
    undo.blur();
    vi.advanceTimersByTime(15_000);
    expect(controls.element.hidden).toBe(true);

    // The change can still be undone from the keyboard, which offers Redo.
    expect(controls.handleKey(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }))).toBe(
        true,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(restore).toHaveBeenCalledOnce();
    expect(controls.element.hidden).toBe(false);
    expect(undo.textContent).toBe("Redo");
});
