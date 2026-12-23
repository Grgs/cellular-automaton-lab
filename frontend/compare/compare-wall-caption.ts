/**
 * The band above the boards: which wall this is and what to watch for, with the
 * run's rule, seed, and tilings beside it. The bar below is left to playback.
 */

import { element as el } from "./compare-dom.js";
import { FEATURED_WALLS, featuredWallFor, type FeaturedWall } from "./compare-featured-walls.js";
import type { CompareRunConfig } from "./compare-run-link.js";

export interface WallCaptionOptions {
    ruleSelect: HTMLSelectElement;
    seedSelect: HTMLSelectElement;
    /** What opens the tilings, adds one, and shares the run. */
    actions: readonly HTMLElement[];
    onChooseWall(wall: FeaturedWall): void;
    /** One sentence for a wall that is not a featured one. */
    describeOwnWall(config: CompareRunConfig): string;
}

export interface WallCaption {
    element: HTMLElement;
    show(config: CompareRunConfig): void;
}

function field(label: string, select: HTMLSelectElement): HTMLElement {
    return el("label", { class: "compare-dock-field" }, [
        el("span", { textContent: label }),
        select,
    ]);
}

export function createWallCaption(options: WallCaptionOptions): WallCaption {
    // "Your own" stands for any setup that is not a featured wall.
    const ownWallOption = el("option", { value: "", textContent: "Your own" });
    const wallSelect = el(
        "select",
        { class: "compare-featured-select", "aria-label": "Featured wall" },
        [
            ownWallOption,
            ...FEATURED_WALLS.map((wall, index) =>
                el("option", {
                    value: String(index),
                    textContent: wall.label,
                    title: wall.description,
                }),
            ),
        ],
    );
    const description = el("p", { class: "compare-caption-description" });

    function choose(wall: FeaturedWall | undefined): void {
        if (wall) {
            options.onChooseWall(wall);
        }
    }

    function turnButton(glyph: string, label: string, by: 1 | -1): HTMLButtonElement {
        const button = el("button", {
            class: "compare-caption-turn",
            type: "button",
            title: label,
            "aria-label": label,
            textContent: glyph,
        });
        button.addEventListener("click", () => {
            const count = FEATURED_WALLS.length;
            // From a wall of your own, forward is the first and back is the last.
            const from =
                wallSelect.value === "" ? (by === 1 ? -1 : count) : Number(wallSelect.value);
            choose(FEATURED_WALLS[(from + by + count) % count]);
        });
        return button;
    }

    wallSelect.addEventListener("change", () => {
        if (wallSelect.value !== "") {
            choose(FEATURED_WALLS[Number(wallSelect.value)]);
        }
    });

    return {
        element: el("div", { class: "compare-caption" }, [
            el("div", { class: "compare-caption-about" }, [
                el("div", { class: "compare-caption-title" }, [
                    turnButton("‹", "Previous featured wall", -1),
                    wallSelect,
                    turnButton("›", "Next featured wall", 1),
                ]),
                description,
            ]),
            el("div", { class: "compare-caption-run" }, [
                field("Rule", options.ruleSelect),
                field("Seed", options.seedSelect),
                ...options.actions,
            ]),
        ]),
        show(config): void {
            const wall = featuredWallFor(config);
            wallSelect.value = wall ? String(FEATURED_WALLS.indexOf(wall)) : "";
            ownWallOption.hidden = wall !== null;
            description.textContent = wall?.description ?? options.describeOwnWall(config);
        },
    };
}
