import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createCompareMoreMenu, flashStatus } from "./compare-dock-controls.js";

describe("more menu", () => {
    function mountMenu() {
        const item = document.createElement("button");
        const onClick = vi.fn(() => document.activeElement);
        item.addEventListener("click", onClick);
        const menu = createCompareMoreMenu([item]);
        document.body.replaceChildren(menu.element);
        const details = menu.element as HTMLDetailsElement;
        details.open = true;
        return { details, item, menu, onClick, summary: details.querySelector("summary") };
    }

    it("closes as an item is used, with the focus back on the menu before the item acts", () => {
        const { details, item, menu, onClick, summary } = mountMenu();
        item.focus();
        item.click();
        expect(onClick).toHaveReturnedWith(summary);
        expect(details.open).toBe(false);
        menu.dispose();
    });

    it("closes on a press elsewhere, but not on one inside", () => {
        const { details, item, menu } = mountMenu();
        item.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        expect(details.open).toBe(true);
        document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        expect(details.open).toBe(false);

        menu.dispose();
        details.open = true;
        document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
        expect(details.open).toBe(true);
    });

    it("says whether there was a menu to close", () => {
        const { item, menu, summary } = mountMenu();
        item.focus();
        expect(menu.close()).toBe(true);
        expect(document.activeElement).toBe(summary);
        expect(menu.close()).toBe(false);
        menu.dispose();
    });
});

describe("status messages", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows a message for a moment, keeps an error, and skips the quiet ones", async () => {
        const status = document.createElement("div");
        const stop = flashStatus(status, (message) => message === "Playing");
        const say = async (message: string): Promise<boolean> => {
            status.textContent = message;
            await Promise.resolve();
            return status.classList.contains("is-shown");
        };

        expect(await say("Copied run link.")).toBe(true);
        vi.advanceTimersByTime(5_000);
        expect(status.classList.contains("is-shown")).toBe(false);

        expect(await say("Error: no")).toBe(true);
        vi.advanceTimersByTime(60_000);
        expect(status.classList.contains("is-shown")).toBe(true);

        expect(await say("Playing")).toBe(false);
        stop();
        expect(await say("Copied run link.")).toBe(false);
    });
});
