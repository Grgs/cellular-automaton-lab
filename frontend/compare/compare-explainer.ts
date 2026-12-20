/** The inspector's explainer, plus the general help text it shares with Setup. */

import type { SeedFilmstripResult } from "../types/domain.js";
import { element as el } from "./compare-dom.js";
import type { CompareTilingOption as TilingOption } from "./compare-tiling-options.js";

export interface CompareExplainerState {
    inspectedGeometry: string | null;
    filmstrip: SeedFilmstripResult | null;
    frameIndex: number;
}

export interface CompareExplainer {
    element: HTMLElement;
    update(state: CompareExplainerState): void;
}

function explainerItem(title: string, body: string): HTMLElement {
    return el("div", { class: "compare-explainer-item" }, [
        el("span", { class: "compare-explainer-key", textContent: title }),
        el("span", { class: "compare-explainer-copy", textContent: body }),
    ]);
}

function comparisonBasics(): HTMLElement[] {
    return [
        explainerItem("Same seed", "One starting pattern is projected onto every selected board."),
        explainerItem(
            "Same rule",
            "Each board runs the selected rule on the same generation clock.",
        ),
        explainerItem(
            "Different tilings",
            "Topology changes the neighbors, so outcomes can diverge.",
        ),
        el("div", {
            class: "compare-explainer-hint",
            textContent: "Click a board to focus it. Use Open in Lab to continue from a frame.",
        }),
    ];
}

export function createComparisonHelp(): HTMLElement {
    return el("div", { class: "compare-help" }, [
        el("div", { class: "compare-help-title", textContent: "How the comparison works" }),
        ...comparisonBasics(),
    ]);
}

export function createCompareExplainer({
    tilings,
    canEditLive,
}: {
    tilings: readonly TilingOption[];
    canEditLive: boolean;
}): CompareExplainer {
    const title = el("summary", { class: "compare-explainer-title" });
    const body = el("div", { class: "compare-explainer-body" });
    const panel = el("details", { class: "compare-explainer", open: true }, [title, body]);

    // The accessible name tracks the visible summary, so a screen reader hears
    // "Focused board" in speaker view rather than a fixed, now-wrong name.
    function show(heading: string, items: HTMLElement[]): void {
        title.textContent = heading;
        panel.setAttribute("aria-label", heading);
        body.replaceChildren(...items);
    }

    return {
        element: panel,
        update({ inspectedGeometry, filmstrip, frameIndex }): void {
            const tiling = inspectedGeometry
                ? filmstrip?.tilings.find((entry) => entry.geometry === inspectedGeometry)
                : undefined;
            if (!filmstrip || !tiling) {
                show("What you are seeing", comparisonBasics());
                return;
            }
            const frame = tiling.frames[frameIndex] ?? {};
            const liveCells = Object.values(frame).filter((state) => state !== 0).length;
            const family = tilings.find((option) => option.geometry === tiling.geometry)?.family;
            show("Focused board", [
                explainerItem("Board", tiling.label || tiling.geometry),
                explainerItem(
                    "Generation",
                    `${frameIndex} of ${Math.max(filmstrip.frame_count - 1, 0)}`,
                ),
                explainerItem("Live count", `${liveCells} live cells`),
                explainerItem(
                    "Current tiling",
                    `${family ? family.replace(/-/g, " ") : "tiling"} · ${tiling.geometry}`,
                ),
                explainerItem(
                    "Open in Lab",
                    "Loads this exact generation into the single-board editor.",
                ),
                ...(canEditLive
                    ? [
                          explainerItem(
                              "Edit live",
                              "Forks this generation into an editable board that stays on the wall.",
                          ),
                      ]
                    : []),
            ]);
        },
    };
}
