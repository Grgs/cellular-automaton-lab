/** The inspector's explainer, plus the general help text it shares with Setup. */

import { describeTilingEvidence } from "../aperiodic-family-registry.js";
import type { SeedFilmstripResult } from "../types/domain.js";
import { element as el } from "./compare-dom.js";
import type { CompareTilingOption as TilingOption } from "./compare-tiling-options.js";

export interface CompareExplainerState {
    inspectedGeometry: string | null;
    filmstrip: SeedFilmstripResult | null;
    frameIndex: number;
    /** The inspected board's non-zero cells at this generation. */
    cells: Readonly<Record<string, number>>;
    /** Whether some of them may lie off the board. */
    isEndless?: boolean;
}

export interface CompareExplainer {
    element: HTMLElement;
    update(state: CompareExplainerState): void;
}

const DISK_NOTE =
    "Every tile is the same size in the hyperbolic plane; a flat page has to shrink them. " +
    "The tiling goes on forever, but this board stops at the rim, where a large share of " +
    "its tiles are, so the rim soon changes the middle.";

/** The hyperbolic tilings with more than three tiles at a corner. */
const QUIET_BY_EDGES = new Set(["hyperbolic-5-4", "hyperbolic-4-5", "hyperbolic-3-7"]);
const QUIET_NOTE =
    "Under Life: B2/S23, most patterns here die or settle within about ten generations. They " +
    "keep going when Neighbors, in Setup, is Touching at a corner too.";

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
            textContent: "Draw on a board to change only that one. Click its name to enlarge it.",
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
}: {
    tilings: readonly TilingOption[];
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
        update({ inspectedGeometry, filmstrip, frameIndex, cells, isEndless }): void {
            const tiling = inspectedGeometry
                ? filmstrip?.tilings.find((entry) => entry.geometry === inspectedGeometry)
                : undefined;
            if (!filmstrip || !tiling) {
                show("What you are seeing", comparisonBasics());
                return;
            }
            const liveCells = Object.keys(cells).length;
            const option = tilings.find((entry) => entry.geometry === tiling.geometry);
            const family = option?.family;
            show("Focused board", [
                explainerItem("Board", tiling.label || tiling.geometry),
                explainerItem("Generation", `${frameIndex}`),
                explainerItem(
                    "Live count",
                    `${liveCells} ${isEndless ? "in the whole pattern" : "on the whole board"}`,
                ),
                explainerItem(
                    "Current tiling",
                    `${family ? family.replace(/-/g, " ") : "tiling"} · ${tiling.geometry}`,
                ),
                ...(option
                    ? [
                          explainerItem(
                              "Evidence",
                              describeTilingEvidence(option.tilingFamily, family),
                          ),
                      ]
                    : []),
                ...(family === "hyperbolic" ? [explainerItem("Rim", DISK_NOTE)] : []),
                ...(QUIET_BY_EDGES.has(tiling.geometry)
                    ? [explainerItem("Neighbors", QUIET_NOTE)]
                    : []),
                explainerItem(
                    "Drawing",
                    "Changes only this board. Rejoin drops it; Apply to all restarts every board from it.",
                ),
            ]);
        },
    };
}
