/**
 * The statistical-analysis dialog: a stage-wide overlay with a dimmed wall
 * behind it, so the phase portrait and the wide result table get real room.
 * It owns visibility and focus; the panel owns what runs while it is open.
 */

import { element as el } from "./compare-dom.js";

export interface CompareAnalysisOverlayOptions {
    /** The dock button that opens the overlay and takes focus back. */
    opener: HTMLButtonElement;
    runButton: HTMLButtonElement;
    resultsArea: HTMLElement;
    /** Make the workspace behind the dialog inert while it is open. */
    setBackgroundInert(inert: boolean): void;
    onOpen(): void;
    onClose(): void;
}

export interface CompareAnalysisOverlay {
    element: HTMLElement;
    isOpen(): boolean;
    open(): void;
    /** Returns true when the overlay was open. */
    close(options?: { restoreFocus?: boolean }): boolean;
}

export function createCompareAnalysisOverlay(
    options: CompareAnalysisOverlayOptions,
): CompareAnalysisOverlay {
    const { opener, runButton, resultsArea } = options;
    let open = false;
    let focusReturn: HTMLElement | null = null;

    const closeButton = el(
        "button",
        {
            class: "compare-close compare-analysis-close",
            type: "button",
            title: "Close analysis",
            "aria-label": "Close analysis",
        },
        ["✕"],
    );
    // A decorative click-to-dismiss layer; Escape and the ✕ button are the
    // accessible closers, so keep it out of the a11y tree (and off the tab order).
    const backdrop = el("button", {
        class: "compare-analysis-backdrop",
        type: "button",
        tabindex: "-1",
        "aria-hidden": "true",
    });
    const overlay = el("div", { class: "compare-analysis-overlay", hidden: true, inert: true }, [
        backdrop,
        el(
            "div",
            {
                class: "compare-analysis-panel",
                role: "dialog",
                "aria-modal": "true",
                "aria-label": "Statistical analysis",
            },
            [
                el("div", { class: "compare-analysis-header" }, [
                    el("strong", {
                        class: "compare-analysis-title",
                        textContent: "Statistical analysis",
                    }),
                    closeButton,
                ]),
                el("div", { class: "compare-analysis compare-analysis-body" }, [
                    el("p", {
                        class: "compare-intro",
                        textContent:
                            "Run the same seed to a fixed horizon and chart how each topology diverges — a phase portrait plus a per-tiling result table.",
                    }),
                    runButton,
                    resultsArea,
                ]),
            ],
        ),
    ]);

    function close({ restoreFocus = true }: { restoreFocus?: boolean } = {}): boolean {
        if (!open) {
            return false;
        }
        options.onClose();
        open = false;
        overlay.setAttribute("inert", "");
        overlay.hidden = true;
        options.setBackgroundInert(false);
        opener.setAttribute("aria-expanded", "false");
        const target = focusReturn?.isConnected ? focusReturn : opener;
        focusReturn = null;
        if (restoreFocus) {
            target.focus();
        }
        return true;
    }

    function trapFocus(event: KeyboardEvent): void {
        if (!open || event.key !== "Tab") {
            return;
        }
        // Closed details menus contain buttons that cannot take focus. Include
        // their summary controls, but skip the hidden menu actions.
        const focusable = [
            ...overlay.querySelectorAll<HTMLElement>(
                'button:not([disabled]):not([tabindex="-1"]), summary',
            ),
        ].filter(
            (element) =>
                !element.closest("details:not([open])") ||
                element.matches("details:not([open]) > summary"),
        );
        const first = focusable[0];
        const last = focusable.at(-1);
        if (!first || !last) {
            event.preventDefault();
            closeButton.focus();
            return;
        }
        const activeElement = document.activeElement;
        const outside = !overlay.contains(activeElement);
        if (event.shiftKey && (activeElement === first || outside)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && (activeElement === last || outside)) {
            event.preventDefault();
            first.focus();
        }
    }

    closeButton.addEventListener("click", () => close());
    backdrop.addEventListener("click", () => close());
    overlay.addEventListener("keydown", trapFocus);

    return {
        element: overlay,
        isOpen: () => open,
        open(): void {
            if (open) {
                return;
            }
            focusReturn =
                document.activeElement instanceof HTMLElement ? document.activeElement : opener;
            open = true;
            options.setBackgroundInert(true);
            overlay.hidden = false;
            overlay.removeAttribute("inert");
            opener.setAttribute("aria-expanded", "true");
            options.onOpen();
            closeButton.focus();
        },
        close,
    };
}
