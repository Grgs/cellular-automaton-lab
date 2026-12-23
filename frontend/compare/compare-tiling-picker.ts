/** The Setup sheet's searchable tiling checklist, presets, and selected chips. */

import { wallLimitMessage } from "./compare-capacity.js";
import { element as el } from "./compare-dom.js";
import type { CompareTilingOption as TilingOption } from "./compare-tiling-options.js";
import {
    describeSelection,
    matchingPreset,
    selectionForPreset,
    TILING_PRESETS,
    type CompareTilingSelection,
    type TilingPreset,
} from "./compare-tiling-selection.js";

const FAMILY_COLORS: Readonly<Record<string, string>> = {
    regular: "#bf5a36",
    mixed: "#2f6f4f",
    periodic: "#2f6f4f",
    aperiodic: "#3a5a9f",
};

function familyColor(family: string): string {
    return FAMILY_COLORS[family] ?? "#6d756f";
}

export interface CompareTilingPickerOptions {
    tilings: readonly TilingOption[];
    selection: CompareTilingSelection;
    /** Whether the selected rule can run on a tiling. */
    isCompatible(option: TilingOption): boolean;
    /** A user edit is about to change the selection. */
    onBeforeEdit(): void;
    /** A user edit changed the selection: refresh previews and rebuild the wall. */
    onSelectionChange(): void;
    /** The list itself must be redrawn (the panel prunes the selection first). */
    requestRender(): void;
    /** Refresh every summary that depends on the selection, including this one. */
    requestSummary(): void;
    showStatus(message: string): void;
}

export interface CompareTilingPicker {
    element: HTMLElement;
    searchInput: HTMLInputElement;
    render(): void;
    refreshSummary(): void;
    summaryText(): string;
}

interface TilingRow {
    option: TilingOption;
    row: HTMLElement;
    checkbox: HTMLInputElement;
}

export function createCompareTilingPicker(
    options: CompareTilingPickerOptions,
): CompareTilingPicker {
    const { tilings, selection, isCompatible } = options;

    const searchInput = el("input", {
        class: "compare-field compare-tilings-search",
        type: "search",
        placeholder: "Search tilings",
        "aria-label": "Search tilings",
    });
    const summary = el("span", {
        class: "compare-tilings-summary",
        id: "compare-tilings-summary",
    });
    const chips = el("div", {
        class: "compare-selected-tilings",
        "aria-label": "Selected tilings",
    });
    const list = el("div", { class: "compare-tilings" });
    const familyCounts = new Map<string, HTMLElement>();
    const rows: TilingRow[] = [];
    const presetButtons = TILING_PRESETS.map(([preset, label]) => {
        const button = el("button", {
            class: "compare-mini",
            type: "button",
            textContent: label,
            title: `Select ${label} tilings`,
            "aria-pressed": "false",
        });
        button.addEventListener("click", () => applyPreset(preset));
        return { preset, button };
    });
    searchInput.addEventListener("input", () => options.requestRender());

    function summaryText(): string {
        return describeSelection(selection, tilings, tilings.filter(isCompatible).length);
    }

    function applyPreset(preset: TilingPreset): void {
        options.onBeforeEdit();
        const omitted = selection.replaceAll(selectionForPreset(preset, tilings));
        options.requestRender();
        options.onSelectionChange();
        if (omitted > 0) {
            options.showStatus(
                `${wallLimitMessage()} ${omitted} tiling${omitted === 1 ? " was" : "s were"} not added.`,
            );
        }
    }

    function toggleTiling(option: TilingOption, checkbox: HTMLInputElement): void {
        options.onBeforeEdit();
        if (!isCompatible(option)) {
            checkbox.checked = false;
            selection.remove(option.geometry);
            options.requestSummary();
            return;
        }
        const doesNotFit = checkbox.checked ? selection.whyDoesNotFit(option.geometry) : null;
        if (doesNotFit) {
            checkbox.checked = false;
            options.showStatus(doesNotFit);
            options.requestSummary();
            return;
        }
        if (checkbox.checked) {
            selection.add(option.geometry);
        } else {
            selection.remove(option.geometry);
        }
        options.requestSummary();
        options.onSelectionChange();
    }

    function tilingRow(option: TilingOption): HTMLElement {
        const checkbox = el("input", { type: "checkbox" });
        checkbox.addEventListener("change", () => toggleTiling(option, checkbox));
        const row = el("label", { class: "compare-tiling" }, [
            checkbox,
            el("span", { textContent: option.label }),
        ]);
        rows.push({ option, row, checkbox });
        return row;
    }

    /** What fits changes with the grid size and with every tiling added or removed. */
    function refreshRow({ option, row, checkbox }: TilingRow): void {
        const compatible = isCompatible(option);
        const chosen = selection.has(option.geometry);
        const blocked = !compatible
            ? "Unsupported for the selected rule"
            : chosen
              ? null
              : selection.whyDoesNotFit(option.geometry);
        checkbox.checked = compatible && chosen;
        checkbox.disabled = blocked !== null;
        checkbox.title = row.title = blocked ?? "";
        row.classList.toggle("is-disabled", !compatible);
        row.classList.toggle("is-selected", compatible && chosen);
    }

    function familyGroup(family: string, members: readonly TilingOption[]): HTMLElement {
        const count = el("span", { class: "compare-family-count", "data-family": family });
        familyCounts.set(family, count);
        return el("div", { class: "compare-tilings-group" }, [
            el("div", { class: "compare-tilings-family" }, [
                el("span", { class: "compare-dot", style: `background:${familyColor(family)}` }),
                el("span", { textContent: family }),
                count,
            ]),
            ...members.map(tilingRow),
        ]);
    }

    function render(): void {
        familyCounts.clear();
        rows.length = 0;
        const query = searchInput.value.trim().toLowerCase();
        const byFamily = new Map<string, TilingOption[]>();
        for (const option of tilings) {
            const matches = [option.label, option.geometry, option.family].some((value) =>
                value.toLowerCase().includes(query),
            );
            if (matches) {
                const members = byFamily.get(option.family) ?? [];
                members.push(option);
                byFamily.set(option.family, members);
            }
        }
        if (byFamily.size === 0) {
            list.replaceChildren(
                el("div", {
                    class: "compare-tilings-empty",
                    textContent: "No tilings match this search.",
                }),
            );
            return;
        }
        list.replaceChildren(
            ...[...byFamily].map(([family, members]) => familyGroup(family, members)),
        );
        rows.forEach(refreshRow);
    }

    function selectedChip(option: TilingOption): HTMLElement {
        const label = `Remove ${option.label} from the comparison`;
        const chip = el(
            "button",
            { class: "compare-selected-chip", type: "button", title: label, "aria-label": label },
            [
                el("span", { class: "compare-selected-chip-label", textContent: option.label }),
                el("span", {
                    class: "compare-selected-chip-remove",
                    "aria-hidden": "true",
                    textContent: "×",
                }),
            ],
        );
        chip.addEventListener("click", () => {
            options.onBeforeEdit();
            selection.remove(option.geometry);
            options.requestRender();
            options.onSelectionChange();
        });
        return chip;
    }

    function refreshChips(): void {
        const chosen = tilings.filter((option) => selection.has(option.geometry));
        chips.classList.toggle("is-empty", chosen.length === 0);
        if (chosen.length === 0) {
            chips.replaceChildren(
                el("span", {
                    class: "compare-selected-empty",
                    textContent: "No tilings selected.",
                }),
            );
            return;
        }
        chips.replaceChildren(
            el("span", { class: "compare-selected-label", textContent: "Selected" }),
            ...chosen.map(selectedChip),
        );
    }

    return {
        element: el("div", { class: "compare-tilings-block" }, [
            el("div", { class: "compare-tilings-controls" }, [
                summary,
                el("div", { class: "compare-tilings-tools" }, [
                    searchInput,
                    el(
                        "div",
                        { class: "compare-tilings-presets" },
                        presetButtons.map(({ button }) => button),
                    ),
                ]),
            ]),
            chips,
            list,
        ]),
        searchInput,
        render,
        refreshSummary(): void {
            summary.textContent = summaryText();
            refreshChips();
            rows.forEach(refreshRow);
            for (const [family, node] of familyCounts) {
                const members = tilings.filter(
                    (option) => option.family === family && isCompatible(option),
                );
                const chosen = members.filter((option) => selection.has(option.geometry));
                node.textContent = `${chosen.length}/${members.length}`;
            }
            const active = matchingPreset(selection, tilings);
            for (const { preset, button } of presetButtons) {
                button.classList.toggle("is-active", preset === active);
                button.setAttribute("aria-pressed", preset === active ? "true" : "false");
            }
        },
        summaryText,
    };
}
