/** The wall's small menus, such as the bar's for the less used surfaces, and the brief messages above the bar. */

import { element as el } from "./compare-dom.js";

const TOAST_MS = 4_000;

export interface CompareMoreMenu {
    element: HTMLElement;
    /** Returns true when the menu was open. */
    close(): boolean;
    dispose(): void;
}

export function createCompareMoreMenu(
    items: readonly HTMLButtonElement[],
    {
        label = "More",
        title = "Setup, analysis and inspector",
        toggleClass = "compare-dock-icon",
        // Names the menu's own classes, so that two menus can be told apart.
        name = "compare-more",
    } = {},
): CompareMoreMenu {
    const summary = el("summary", {
        class: `${toggleClass} ${name}-toggle`,
        title,
        textContent: label,
    });
    const menu = el("details", { class: `compare-menu ${name}` }, [
        summary,
        el("div", { class: `compare-menu-items ${name}-items` }, [...items]),
    ]);

    function close(): boolean {
        const wasOpen = menu.open;
        menu.open = false;
        return wasOpen;
    }

    // Before the item acts: a surface that opens returns focus to whatever had it,
    // and the item itself is about to be hidden.
    menu.addEventListener(
        "click",
        (event) => {
            const item = event.target instanceof Element ? event.target.closest("button") : null;
            if (item && menu.open) {
                summary.focus();
                close();
            }
        },
        { capture: true },
    );
    const closeFromOutside = (event: Event): void => {
        if (event.target instanceof Node && !menu.contains(event.target)) {
            close();
        }
    };
    document.addEventListener("pointerdown", closeFromOutside);

    return {
        element: menu,
        close(): boolean {
            const hadFocus = menu.contains(document.activeElement);
            const wasOpen = close();
            if (wasOpen && hadFocus) {
                summary.focus();
            }
            return wasOpen;
        },
        dispose: () => document.removeEventListener("pointerdown", closeFromOutside),
    };
}

/**
 * Show each new message above the bar for a moment. Screen readers hear every
 * message; `isQuiet` picks those the boards already show. Errors stay.
 */
export function flashStatus(
    status: HTMLElement,
    isQuiet: (message: string) => boolean,
): () => void {
    let timer = 0;
    const observer = new MutationObserver(() => {
        const message = status.textContent ?? "";
        window.clearTimeout(timer);
        status.classList.toggle("is-shown", message !== "" && !isQuiet(message));
        if (!message.startsWith("Error")) {
            timer = window.setTimeout(() => status.classList.remove("is-shown"), TOAST_MS);
        }
    });
    observer.observe(status, { childList: true, characterData: true, subtree: true });
    return () => {
        observer.disconnect();
        window.clearTimeout(timer);
    };
}
