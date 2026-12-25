/**
 * The run's editable fields: reading them into a config, writing a config back,
 * and saying what is wrong with them. The panel owns what an edit triggers.
 */

import type { BoardSize } from "../types/domain.js";
import { element as el } from "./compare-dom.js";
import {
    MAX_COMPARE_GRID_SIZE,
    MAX_COMPARE_SEED_LENGTH,
    MIN_COMPARE_GRID_SIZE,
} from "./compare-limits.js";
import { NEIGHBOR_OPTIONS, SEED_SHAPE_OPTIONS, TRAVERSAL_OPTIONS } from "./compare-options.js";
import type { CompareRunConfig } from "./compare-run-link.js";
import { hasWires, isWireRun, needsWires, WIRE_CHOICE, WIRE_SEED } from "./compare-wire-seed.js";

export const DEFAULT_SEED = "01100 11000 01000";

export interface CompareRunConfigForm {
    ruleSelect: HTMLSelectElement;
    seedInput: HTMLInputElement;
    /** "" = the seed field's bits; otherwise a named shape (Policy A), or Wire. */
    shapeSelect: HTMLSelectElement;
    traversalSelect: HTMLSelectElement;
    gridInput: HTMLInputElement;
    /** Whether tiles that only touch at a corner count as neighbors. */
    neighborSelect: HTMLSelectElement;
    /** Whether the seed comes from the menu, and not from the seed field. */
    isShapeMode(): boolean;
    /** The bits that run; Wire's own when it is chosen. */
    seed(): string;
    /** The named shape that runs, or "" for bits. */
    pattern(): string;
    /**
     * Offer Wire if the chosen rule needs it. Unless the seed has to stay, also
     * choose it then, and go back to the seed before it for any other rule.
     */
    followRule(options: { keepSeed: boolean }): void;
    gridSize(): number;
    /** The board size an opened pattern brought for this tiling, if any. */
    boardSize(geometry: string): BoardSize | undefined;
    runConfig(rule: string, geometries: readonly string[]): CompareRunConfig;
    /** Show a saved or linked config; values a select does not offer are skipped. */
    write(config: CompareRunConfig): void;
    wallProblem(): string | null;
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
    const wireOption = el("option", { value: WIRE_CHOICE, textContent: "Wire" });
    /** The last seed chosen that was not Wire. */
    let otherSeed = shapeSelect.value;
    shapeSelect.addEventListener("change", () => {
        if (shapeSelect.value !== WIRE_CHOICE) {
            otherSeed = shapeSelect.value;
        }
        // The seed pad cannot draw wires, so drawing starts from some.
        if (
            shapeSelect.value === "" &&
            needsWires(ruleSelect.value) &&
            !hasWires(seedInput.value)
        ) {
            seedInput.value = WIRE_SEED;
        }
    });
    const traversalSelect = el(
        "select",
        { class: "compare-field" },
        TRAVERSAL_OPTIONS.map((option) =>
            el("option", { value: option.value, textContent: option.label }),
        ),
    );
    const neighborSelect = el(
        "select",
        {
            class: "compare-field",
            title: "Which tiles a rule counts, on every board. The square and triangle grids always count corners.",
        },
        NEIGHBOR_OPTIONS.map((option) =>
            el("option", { value: option.value, textContent: option.label }),
        ),
    );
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
    const isWire = (): boolean => shapeSelect.value === WIRE_CHOICE;
    const seed = (): string => (isWire() ? WIRE_SEED : seedInput.value);
    const pattern = (): string => (isWire() ? "" : shapeSelect.value);

    /** List Wire only for a rule that needs it. Taking it away unselects it. */
    function offerWire(): void {
        if (!needsWires(ruleSelect.value)) {
            wireOption.remove();
        } else if (!wireOption.parentElement) {
            shapeSelect.options[0]?.after(wireOption);
        }
    }

    function followRule({ keepSeed }: { keepSeed: boolean }): void {
        const wasWire = isWire();
        if (!wasWire) {
            otherSeed = shapeSelect.value;
        }
        offerWire();
        if (needsWires(ruleSelect.value)) {
            if (!keepSeed && (isShapeMode() || !hasWires(seedInput.value))) {
                shapeSelect.value = WIRE_CHOICE;
            }
        } else if (wasWire && keepSeed) {
            shapeSelect.value = "";
            seedInput.value = WIRE_SEED;
        } else if (wasWire) {
            shapeSelect.value = otherSeed;
        }
    }

    const gridSize = (): number =>
        clampNumber(gridInput.value, MIN_COMPARE_GRID_SIZE, MAX_COMPARE_GRID_SIZE, 16);

    function wallProblem(): string | null {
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
        gridInput,
        neighborSelect,
        isShapeMode,
        seed,
        pattern,
        followRule,
        gridSize,
        boardSize: (geometry) => boardSizes[geometry],
        runConfig: (rule, geometries) => ({
            seed: seed(),
            rule,
            traversal: traversalSelect.value,
            grid_size: gridSize(),
            geometries,
            ...(pattern() ? { pattern: pattern() } : {}),
            ...sizesFor(geometries),
            ...(neighborSelect.value === "" ? {} : { corner_neighbors: true }),
        }),
        write(config): void {
            if (selectHasValue(ruleSelect, config.rule)) {
                ruleSelect.value = config.rule;
            }
            offerWire();
            if (selectHasValue(traversalSelect, config.traversal)) {
                traversalSelect.value = config.traversal;
            }
            gridInput.value = String(config.grid_size);
            boardSizes = config.board_sizes ?? {};
            neighborSelect.value = config.corner_neighbors ? "corners" : "";
            if (wireOption.parentElement && isWireRun(config)) {
                // The seed field keeps the user's own bits.
                shapeSelect.value = WIRE_CHOICE;
                return;
            }
            seedInput.value = config.seed;
            shapeSelect.value =
                config.pattern && selectHasValue(shapeSelect, config.pattern) ? config.pattern : "";
            otherSeed = shapeSelect.value;
        },
        wallProblem,
    };
}
