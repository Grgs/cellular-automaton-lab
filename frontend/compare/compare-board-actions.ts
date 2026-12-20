/** Taking a board's pattern elsewhere and bringing one in: link, clipboard, file. */

import {
    buildPatternFilename,
    downloadPatternFile,
    parsePatternText,
    readClipboardText,
    readPatternFile,
    serializePatternPayload,
    writeClipboardText,
} from "../pattern-io.js";
import { buildShareUrl } from "../share-link.js";
import type { ParsedPattern, PatternPayload } from "../types/domain.js";
import { createCompareMoreMenu, type CompareMoreMenu } from "./compare-dock-controls.js";
import { element as el } from "./compare-dom.js";

export type CompareBoardAction = "share" | "copy" | "paste" | "import" | "export";

const ACTIONS: readonly { action: CompareBoardAction; label: string; title: string }[] = [
    { action: "share", label: "Copy link", title: "Copy a link to this board as it is now" },
    { action: "copy", label: "Copy pattern", title: "Copy this board's pattern" },
    { action: "paste", label: "Paste pattern", title: "Open a copied pattern" },
    { action: "import", label: "Import file…", title: "Open a pattern file" },
    { action: "export", label: "Export file", title: "Save this board's pattern as a file" },
];

export interface CompareBoardActionsOptions {
    /** The board to act on, as it is now; null when there is none. */
    getPattern(): PatternPayload | null;
    onOpen(pattern: ParsedPattern): Promise<unknown>;
    report(message: string): void;
}

export interface CompareBoardActions {
    element: HTMLElement;
    run(action: CompareBoardAction): Promise<void>;
    closeMenu(): boolean;
    dispose(): void;
}

/** A link that opens on this board alone, without this page's own route. */
export function boardShareUrl(pattern: PatternPayload): string {
    return buildShareUrl(pattern, window.location.href.split("#")[0] ?? "");
}

export function createCompareBoardActions(
    options: CompareBoardActionsOptions,
): CompareBoardActions {
    const fileInput = el("input", {
        type: "file",
        accept: ".json,application/json",
        class: "compare-board-file",
        "aria-label": "Pattern file",
        hidden: true,
    });
    const menu: CompareMoreMenu = createCompareMoreMenu(
        ACTIONS.map(({ action, label, title }) => {
            const button = el("button", {
                class: "compare-board-action",
                type: "button",
                title,
                "data-action": action,
                textContent: label,
            });
            button.addEventListener("click", () => void run(action));
            return button;
        }),
        {
            label: "Pattern",
            title: "Share, copy, or open a pattern",
            toggleClass: "compare-hero-tool",
            name: "compare-pattern-menu",
        },
    );

    async function attempt(action: () => Promise<void>): Promise<void> {
        try {
            await action();
        } catch (error) {
            options.report(`Error: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    function boardPattern(): PatternPayload {
        const pattern = options.getPattern();
        if (!pattern) {
            throw new Error("Choose a board first.");
        }
        return pattern;
    }

    async function perform(action: CompareBoardAction): Promise<void> {
        switch (action) {
            case "share":
                await writeClipboardText(boardShareUrl(boardPattern()));
                options.report("Copied a link to this board.");
                return;
            case "copy":
                await writeClipboardText(serializePatternPayload(boardPattern()));
                options.report("Copied this board's pattern.");
                return;
            case "export": {
                const pattern = boardPattern();
                downloadPatternFile(
                    serializePatternPayload(pattern),
                    buildPatternFilename(pattern),
                );
                options.report("Saved this board's pattern.");
                return;
            }
            case "paste":
                await options.onOpen(parsePatternText(await readClipboardText()));
                return;
            case "import":
                fileInput.click();
        }
    }

    function run(action: CompareBoardAction): Promise<void> {
        return attempt(() => perform(action));
    }

    fileInput.addEventListener("change", () => {
        const file = fileInput.files?.[0];
        void attempt(async () => {
            if (file) {
                await options.onOpen(parsePatternText(await readPatternFile(file)));
            }
        }).finally(() => {
            // So choosing the same file again counts as a change.
            fileInput.value = "";
        });
    });

    return {
        element: el("div", { class: "compare-board-actions" }, [menu.element, fileInput]),
        run,
        closeMenu: () => menu.close(),
        dispose: () => menu.dispose(),
    };
}
