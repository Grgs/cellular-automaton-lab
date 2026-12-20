/**
 * The run's editable fields: reading them into a config, writing a config back,
 * and saying what is wrong with them. The panel owns what an edit triggers.
 */

import type { BoardSize, CompareRequest } from "../types/domain.js";
import { element as el } from "./compare-dom.js";
import {
    MAX_ANALYSIS_STEPS,
    MAX_COMPARE_GRID_SIZE,
    MAX_COMPARE_SEED_LENGTH,
    MIN_COMPARE_GRID_SIZE,
    MIN_COMPARE_STEPS,
} from "./compare-limits.js";
import { SEED_SHAPE_OPTIONS, TRAVERSAL_OPTIONS } from "./compare-options.js";
import type { CompareRunConfig } from "./compare-run-link.js";

export const DEFAULT_SEED = "01100 11000 01000";

export interface CompareRunConfigForm {
    ruleSelect: HTMLSelectElement;
    seedInput: HTMLInputElement;
    /** "" = bit-string seed; otherwise a named shape (Policy A). */
    shapeSelect: HTMLSelectElement;
    traversalSelect: HTMLSelectElement;
    analysisStepsInput: HTMLInputElement;
    gridInput: HTMLInputElement;
    isShapeMode(): boolean;
    gridSize(): number;
    /** The board size an opened pattern brought for this tiling, if any. */
    boardSize(geometry: string): BoardSize | undefined;
    runConfig(rule: string, geometries: readonly string[]): CompareRunConfig;
    analysisRequest(rule: string, geometries: readonly string[]): CompareRequest;
    /** Show a saved or linked config; values a select does not offer are skipped. */
    write(config: CompareRunConfig): void;
    wallProblem(): string | null;
    analysisProblem(): string | null;
}

export function selectHasValue(select: HTMLSelectElement, value: string): boolean {
    return [...select.options].some((option) => option.value === value);
}

function clampNumber(raw: string, low: number, high: number, fallback: number): number {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.min(high, Math.max(low, parsed)) : fallback;
}

function numberField(value: number, min: number, max: number): HTMLInputElement {
    return el("input", {
        class: "compare-field",
        type: "number",
        value: String(value),
        min: String(min),
        max: String(max),
    });
}

function integerRangeProblem(field: HTMLInputElement, label: string): string | null {
    const value = Number(field.value);
    const minimum = Number(field.min);
    const maximum = Number(field.max);
    return Number.isInteger(value) && value >= minimum && value <= maximum
        ? null
        : `${label} must be an integer from ${minimum} to ${maximum}.`;
}

export function createCompareRunConfigForm(): CompareRunConfigForm {
    // Rule and seed sit in the wall's bar; the rest of the fields are in Setup.
    const ruleSelect = el("select", {
        class: "compare-dock-select",
        "aria-label": "Comparison rule",
        title: "Choose the comparison rule",
    });
    const seedInput = el("input", {
        class: "compare-field",
        type: "text",
        value: DEFAULT_SEED,
        maxlength: String(MAX_COMPARE_SEED_LENGTH),
        spellcheck: "false",
    });
    const shapeSelect = el(
        "select",
        {
            class: "compare-dock-select",
            "aria-label": "Comparison seed",
            title: "Choose the shared seed",
        },
        SEED_SHAPE_OPTIONS.map((option) =>
            el("option", { value: option.value, textContent: option.label }),
        ),
    );
    const traversalSelect = el(
        "select",
        { class: "compare-field" },
        TRAVERSAL_OPTIONS.map((option) =>
            el("option", { value: option.value, textContent: option.label }),
        ),
    );
    const analysisStepsInput = numberField(50, MIN_COMPARE_STEPS, MAX_ANALYSIS_STEPS);
    const gridInput = numberField(16, MIN_COMPARE_GRID_SIZE, MAX_COMPARE_GRID_SIZE);

    let boardSizes: Readonly<Record<string, BoardSize>> = {};
    for (const type of ["input", "change"]) {
        // Choosing a size for every board replaces the ones patterns brought.
        gridInput.addEventListener(type, () => {
            boardSizes = {};
        });
    }
    const sizesFor = (geometries: readonly string[]): Pick<CompareRunConfig, "board_sizes"> => {
        const sizes = Object.entries(boardSizes).filter(([name]) => geometries.includes(name));
        return sizes.length > 0 ? { board_sizes: Object.fromEntries(sizes) } : {};
    };

    const isShapeMode = (): boolean => shapeSelect.value !== "";
    const gridSize = (): number =>
        clampNumber(gridInput.value, MIN_COMPARE_GRID_SIZE, MAX_COMPARE_GRID_SIZE, 16);

    function sharedProblem(): string | null {
        if (!isShapeMode()) {
            if (seedInput.value.trim().length === 0) {
                return "Enter a bit seed or choose a named seed shape.";
            }
            if (seedInput.value.length > MAX_COMPARE_SEED_LENGTH) {
                return `Bit seeds can contain at most ${MAX_COMPARE_SEED_LENGTH} characters.`;
            }
        }
        return integerRangeProblem(gridInput, "Grid size");
    }

    return {
        ruleSelect,
        seedInput,
        shapeSelect,
        traversalSelect,
        analysisStepsInput,
        gridInput,
        isShapeMode,
        gridSize,
        boardSize: (geometry) => boardSizes[geometry],
        runConfig: (rule, geometries) => ({
            seed: seedInput.value,
            rule,
            traversal: traversalSelect.value,
            grid_size: gridSize(),
            geometries,
            ...(isShapeMode() ? { pattern: shapeSelect.value } : {}),
            ...sizesFor(geometries),
        }),
        analysisRequest: (rule, geometries) => ({
            seed: seedInput.value,
            rule,
            traversal: traversalSelect.value,
            steps: clampNumber(analysisStepsInput.value, MIN_COMPARE_STEPS, MAX_ANALYSIS_STEPS, 50),
            grid_size: gridSize(),
            geometries: [...geometries],
            include_states: true,
            ...(isShapeMode() ? { pattern: shapeSelect.value } : {}),
            ...sizesFor(geometries),
        }),
        write(config): void {
            seedInput.value = config.seed;
            if (selectHasValue(ruleSelect, config.rule)) {
                ruleSelect.value = config.rule;
            }
            if (selectHasValue(traversalSelect, config.traversal)) {
                traversalSelect.value = config.traversal;
            }
            gridInput.value = String(config.grid_size);
            boardSizes = config.board_sizes ?? {};
            shapeSelect.value =
                config.pattern && selectHasValue(shapeSelect, config.pattern) ? config.pattern : "";
        },
        wallProblem: sharedProblem,
        analysisProblem: () =>
            sharedProblem() ?? integerRangeProblem(analysisStepsInput, "Analysis steps"),
    };
}
