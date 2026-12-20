/** Actions for the selected board: go back, open in the Lab, edit, share, remove. */

import { MIN_WALL_TILINGS } from "./compare-capacity.js";
import { element as el } from "./compare-dom.js";
import { WAIT_FOR_WALL_UPDATE } from "./compare-setup-strip.js";

export const FAILED_UPDATE_MANAGEMENT_REASON = "Retry the failed update before editing this wall";

export interface CompareHeroToolbeltState {
    /** The board the tools act on, with its display label. */
    board: { geometry: string; label: string } | null;
    focused: boolean;
    forked: boolean;
    running: boolean;
    updateFailed: boolean;
    boardCount: number;
}

export interface CompareHeroToolbelt {
    element: HTMLElement;
    removeButton: HTMLButtonElement;
    update(state: CompareHeroToolbeltState): void;
}

interface CompareHeroToolbeltOptions {
    canEditLive: boolean;
    copyRunButton: HTMLButtonElement;
    onBack(): void;
    onOpenInLab(): void;
    onEditLive(): void;
    onReplace(): void;
    onRemove(): void;
}

function toolButton(
    modifier: string,
    label: string,
    title: string,
    onClick: () => void,
): HTMLButtonElement {
    const button = el("button", { class: `compare-hero-tool ${modifier}`, type: "button", title }, [
        label,
    ]);
    button.addEventListener("click", onClick);
    return button;
}

function actionGroup(name: string, children: HTMLElement[]): HTMLElement {
    return el(
        "div",
        {
            class: `compare-hero-tool-group compare-hero-tool-group-${name.toLowerCase()}`,
            role: "group",
            "aria-label": `${name} actions`,
        },
        [
            el("span", {
                class: "compare-hero-tool-group-label",
                textContent: name,
                "aria-hidden": "true",
            }),
            ...children,
        ],
    );
}

export function createCompareHeroToolbelt(
    options: CompareHeroToolbeltOptions,
): CompareHeroToolbelt {
    const backButton = toolButton(
        "compare-hero-back",
        "Back to wall",
        "Back to the wall",
        options.onBack,
    );
    backButton.setAttribute("aria-label", "Back to the wall");
    const openLabButton = toolButton(
        "compare-hero-open-lab",
        "Open in Lab",
        "Open this generation in the Lab",
        options.onOpenInLab,
    );
    openLabButton.setAttribute("aria-label", "Open this generation in the Lab");
    const forkButton = toolButton(
        "compare-hero-fork",
        "Edit live",
        "Fork this generation into a live, editable board on the wall",
        options.onEditLive,
    );
    const replaceButton = toolButton(
        "compare-inspector-replace",
        "Replace selected",
        "Replace the selected board",
        options.onReplace,
    );
    const removeButton = toolButton(
        "compare-inspector-remove",
        "Remove selected",
        "Remove the selected board",
        options.onRemove,
    );
    const target = el("span", {
        class: "compare-hero-target-context",
        "aria-live": "polite",
        "aria-atomic": "true",
        hidden: true,
    });
    options.copyRunButton.classList.add("compare-hero-tool");
    const toolbelt = el(
        "div",
        {
            class: "compare-hero-toolbelt",
            role: "group",
            "aria-label": "Selected tiling actions",
        },
        [
            target,
            actionGroup("Navigate", [backButton, openLabButton]),
            actionGroup("Edit", [...(options.canEditLive ? [forkButton] : []), replaceButton]),
            actionGroup("Share", [options.copyRunButton]),
            actionGroup("Remove", [removeButton]),
        ],
    );
    // The toolbelt is reparented into the selected hero in speaker view.
    // Own its pointer events so no action bubbles into the board tile's
    // click-to-return-to-gallery behavior.
    toolbelt.addEventListener("click", (event) => event.stopPropagation());

    return {
        element: toolbelt,
        removeButton,
        update({ board, focused, forked, running, updateFailed, boardCount }): void {
            target.hidden = board === null;
            target.textContent = board ? `Selected: ${board.label}` : "";
            backButton.disabled = !focused;
            openLabButton.disabled = running || board === null;
            // Discard, in the pane's own chip, is the way to undo a fork, so
            // hide this rather than offer a confusing second fork.
            forkButton.hidden = forked;
            forkButton.disabled = running;

            replaceButton.disabled = running || updateFailed || board === null;
            replaceButton.setAttribute(
                "aria-label",
                board ? `Replace selected ${board.label}` : "Replace selected tiling",
            );
            replaceButton.title = running
                ? WAIT_FOR_WALL_UPDATE
                : updateFailed
                  ? FAILED_UPDATE_MANAGEMENT_REASON
                  : board
                    ? `Replace selected ${board.label}`
                    : "Select a tiling to replace";

            const removeName = board
                ? `Remove selected ${board.label} from the wall`
                : "Remove selected tiling";
            const removeProblem =
                board === null
                    ? "Select a tiling to remove"
                    : boardCount <= MIN_WALL_TILINGS
                      ? "Keep at least two tilings on the wall"
                      : updateFailed
                        ? FAILED_UPDATE_MANAGEMENT_REASON
                        : running
                          ? WAIT_FOR_WALL_UPDATE
                          : null;
            removeButton.disabled = removeProblem !== null;
            removeButton.setAttribute("aria-label", removeName);
            removeButton.title = removeProblem ?? removeName;
        },
    };
}
