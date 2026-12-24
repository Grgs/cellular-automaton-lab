/**
 * The band above the boards: which wall this is and what to watch for, with the
 * run's rule, seed, and tilings beside it. The bar below is left to playback.
 */

import { element as el } from "./compare-dom.js";
import { FEATURED_WALLS, featuredWallFor } from "./compare-featured-walls.js";
import type { CompareRunConfig } from "./compare-run-link.js";
import type { PageTurn } from "./wall-paging.js";

export interface WallCaptionOptions {
    ruleSelect: HTMLSelectElement;
    seedSelect: HTMLSelectElement;
    /** What opens the tilings, adds one, and shares the run. */
    actions: readonly HTMLElement[];
    getConfig(): CompareRunConfig;
    /** `by` is 1 for a wall further on, -1 for one further back. */
    onChooseWall(config: CompareRunConfig, by: PageTurn): void;
    /** One sentence for a wall that is not a featured one. */
    describeOwnWall(config: CompareRunConfig): string;
}

export interface WallCaption {
    element: HTMLElement;
    show(config: CompareRunConfig): void;
    /** The user's own wall behind the featured one on show, if there is one. */
    ownWall(): CompareRunConfig | null;
    /** Offer this as the user's own wall. */
    keepOwnWall(config: CompareRunConfig | null): void;
    /** Go to the next wall, or the previous one. */
    turn(by: PageTurn): void;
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

    const position = el("span", { class: "compare-caption-position" });
    /** The user's own wall, kept while a featured one is shown. */
    let ownWall: CompareRunConfig | null = null;

    /** Featured walls first, then the user's own, if there is one. */
    const pageCount = (): number =>
        FEATURED_WALLS.length + (ownWall || wallSelect.value === "" ? 1 : 0);
    const currentPage = (): number =>
        wallSelect.value === "" ? FEATURED_WALLS.length : Number(wallSelect.value);

    function showPosition(): void {
        ownWallOption.hidden = wallSelect.value !== "" && ownWall === null;
        position.textContent = `${currentPage() + 1} / ${pageCount()}`;
    }

    /** Leave page `from` for another; `by` is the way the pages move. */
    function goTo(page: number, from: number, by: PageTurn): void {
        if (from === FEATURED_WALLS.length) {
            ownWall = options.getConfig();
        }
        const wall = FEATURED_WALLS[page];
        const config = wall?.config ?? ownWall;
        if (!config) {
            return;
        }
        // At once, so that quick turns count on from here.
        wallSelect.value = wall ? String(page) : "";
        shownPage = page;
        description.textContent = wall?.description ?? options.describeOwnWall(config);
        showPosition();
        options.onChooseWall(config, by);
    }

    function turn(by: PageTurn): void {
        const from = currentPage();
        goTo((from + by + pageCount()) % pageCount(), from, by);
    }

    function turnButton(glyph: string, label: string, by: PageTurn): HTMLButtonElement {
        const button = el("button", {
            class: "compare-caption-turn",
            type: "button",
            title: label,
            "aria-label": label,
            textContent: glyph,
        });
        button.addEventListener("click", () => turn(by));
        return button;
    }

    let shownPage = currentPage();
    wallSelect.addEventListener("change", () => {
        const page = currentPage();
        goTo(page, shownPage, page < shownPage ? -1 : 1);
    });

    return {
        element: el("div", { class: "compare-caption" }, [
            el("div", { class: "compare-caption-about" }, [
                el("div", { class: "compare-caption-title" }, [
                    turnButton("‹", "Previous featured wall", -1),
                    wallSelect,
                    turnButton("›", "Next featured wall", 1),
                    position,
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
            shownPage = currentPage();
            showPosition();
            description.textContent = wall?.description ?? options.describeOwnWall(config);
        },
        ownWall: () => (wallSelect.value === "" ? null : ownWall),
        keepOwnWall(config): void {
            ownWall = config;
            showPosition();
        },
        turn,
    };
}
