/**
 * The set of tilings chosen for the wall, in display order.
 *
 * The selection is the pending truth: rebuilds are debounced, so the boards on
 * screen can lag behind it. What fits is asked each time because it depends on
 * the viewport and the grid size.
 */

import {
    defaultComparisonSelection,
    type CompareTilingOption as TilingOption,
} from "./compare-tiling-options.js";

export const TILING_PRESETS = [
    ["representative", "Representative"],
    ["regular", "Regular"],
    ["mixed", "Mixed"],
    ["aperiodic", "Aperiodic"],
    ["hyperbolic", "Hyperbolic"],
    ["all", "All"],
    ["none", "None"],
] as const;

export type TilingPreset = (typeof TILING_PRESETS)[number][0];

type PresetFamily = "regular" | "mixed" | "aperiodic" | "hyperbolic";

export interface CompareTilingSelection {
    readonly size: number;
    has(geometry: string): boolean;
    /** Snapshot of the selected geometries in display order. */
    geometries(): string[];
    /** Why a tiling cannot join the wall, or take another's place; null when it can. */
    whyDoesNotFit(geometry: string, replacing?: string): string | null;
    add(geometry: string): void;
    remove(geometry: string): void;
    /** Replace everything with the tilings that fit; returns how many did not. */
    replaceAll(geometries: Iterable<string>): number;
    /** Return to an earlier selection, whatever fits now. */
    restore(geometries: Iterable<string>): void;
    /** Swap one tiling for another without moving its place on the wall. */
    swap(previous: string, next: string): void;
    /** Keep only `allowed` tilings; returns true when the selection changed. */
    prune(allowed: readonly TilingOption[], options?: { fillIfEmpty?: boolean }): boolean;
}

export function createCompareTilingSelection(
    initial: Iterable<string>,
    whyDoesNotFit: (geometry: string, others: readonly string[]) => string | null,
): CompareTilingSelection {
    const selected = new Set<string>();

    function replaceAll(geometries: Iterable<string>): number {
        const requested = new Set(geometries);
        selected.clear();
        for (const geometry of requested) {
            if (whyDoesNotFit(geometry, [...selected]) === null) {
                selected.add(geometry);
            }
        }
        return requested.size - selected.size;
    }

    replaceAll(initial);

    return {
        get size(): number {
            return selected.size;
        },
        has: (geometry) => selected.has(geometry),
        geometries: () => [...selected],
        whyDoesNotFit: (geometry, replacing) =>
            whyDoesNotFit(
                geometry,
                [...selected].filter((other) => other !== replacing),
            ),
        add: (geometry) => void selected.add(geometry),
        remove: (geometry) => void selected.delete(geometry),
        replaceAll,
        restore(geometries): void {
            selected.clear();
            for (const geometry of geometries) {
                selected.add(geometry);
            }
        },
        swap(previous, next): void {
            // Deleting and re-adding would append the replacement, moving the
            // board the user edited to the end of the wall.
            const swapped = [...selected].map((geometry) =>
                geometry === previous ? next : geometry,
            );
            selected.clear();
            swapped.forEach((geometry) => selected.add(geometry));
        },
        prune(allowed, { fillIfEmpty = false } = {}): boolean {
            const allowedGeometries = new Set(allowed.map((option) => option.geometry));
            let changed = false;
            for (const geometry of [...selected]) {
                if (!allowedGeometries.has(geometry)) {
                    selected.delete(geometry);
                    changed = true;
                }
            }
            if (fillIfEmpty && selected.size === 0 && allowed.length > 0) {
                replaceAll(allowedGeometries);
                changed = true;
            }
            return changed;
        },
    };
}

/** The picker files edge-to-edge periodic tilings under its "Mixed" preset. */
export function presetFamily(family: string): PresetFamily | null {
    if (family === "mixed" || family === "periodic") {
        return "mixed";
    }
    return family === "regular" || family === "aperiodic" || family === "hyperbolic"
        ? family
        : null;
}

export function selectionForPreset(
    preset: TilingPreset,
    tilings: readonly TilingOption[],
): Set<string> {
    switch (preset) {
        case "representative":
            return defaultComparisonSelection(tilings);
        case "all":
            return new Set(tilings.map((option) => option.geometry));
        case "none":
            return new Set();
        default:
            return new Set(
                tilings
                    .filter((option) => presetFamily(option.family) === preset)
                    .map((option) => option.geometry),
            );
    }
}

/** The preset whose tilings exactly match the selection, if any. */
export function matchingPreset(
    selection: CompareTilingSelection,
    tilings: readonly TilingOption[],
): TilingPreset | null {
    const match = TILING_PRESETS.find(([preset]) => {
        const expected = selectionForPreset(preset, tilings);
        return (
            // A family with no tilings on offer is not what an empty selection means.
            (expected.size > 0 || preset === "none") &&
            expected.size === selection.size &&
            [...expected].every((geometry) => selection.has(geometry))
        );
    });
    return match?.[0] ?? null;
}

/** For example `6 / 40 selected · Regular 3 · Aperiodic 3`. */
export function describeSelection(
    selection: CompareTilingSelection,
    tilings: readonly TilingOption[],
    compatibleCount: number,
): string {
    const counts: Record<PresetFamily, number> = {
        regular: 0,
        mixed: 0,
        aperiodic: 0,
        hyperbolic: 0,
    };
    for (const option of tilings) {
        const family = presetFamily(option.family);
        if (family && selection.has(option.geometry)) {
            counts[family] += 1;
        }
    }
    return [
        `${selection.size} / ${compatibleCount} selected`,
        ...(counts.regular > 0 ? [`Regular ${counts.regular}`] : []),
        ...(counts.mixed > 0 ? [`Mixed ${counts.mixed}`] : []),
        ...(counts.aperiodic > 0 ? [`Aperiodic ${counts.aperiodic}`] : []),
        ...(counts.hyperbolic > 0 ? [`Hyperbolic ${counts.hyperbolic}`] : []),
    ].join(" · ");
}
