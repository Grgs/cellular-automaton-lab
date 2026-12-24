import { formerNames } from "../merged-tilings.js";
import type { AppBootstrapData, TopologyOption } from "../types/domain.js";
import { tilingSearchWords } from "./tiling-search-words.js";

export interface CompareTilingOption {
    geometry: string;
    tilingFamily: string;
    adjacencyMode: string;
    /** The tiling's main variant, which is the one with a drawn thumbnail. */
    previewKey: string;
    label: string;
    family: string;
    group: string;
    order: number;
    renderKind: string;
    sizingMode: string;
    searchWords: readonly string[];
}

export function comparisonTilingOptions(bootstrapData: AppBootstrapData): CompareTilingOption[] {
    return bootstrapData.topology_catalog
        .flatMap((definition) => {
            const main = definition.default_adjacency_mode;
            const modes = Object.keys(definition.geometry_keys).filter((mode) => mode !== main);
            return [main, ...modes].map((mode) => ({ definition, main, mode }));
        })
        .map(({ definition, main, mode }) => ({
            geometry: definition.geometry_keys[mode] ?? "",
            tilingFamily: definition.tiling_family,
            adjacencyMode: mode,
            previewKey: definition.geometry_keys[main] ?? "",
            // Variants of one tiling differ only in which cells count as neighbors.
            label:
                mode === main
                    ? definition.label
                    : `${definition.label} (${definition.mode_labels[mode] ?? mode})`,
            family: definition.family,
            group: definition.picker_group,
            order: definition.picker_order,
            renderKind: definition.render_kind,
            sizingMode: definition.sizing_mode,
            searchWords: tilingSearchWords(definition.tiling_family, definition.label),
        }))
        .filter((option): option is CompareTilingOption => option.geometry.length > 0);
}

const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

function searchable(text: string): string {
    return text
        .toLowerCase()
        .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (digit) => `^${SUPERSCRIPTS.indexOf(digit)}`)
        .replaceAll("-", " ");
}

/** Whether a word in the text begins with this one. */
function hasWord(text: string, word: string): boolean {
    return ` ${text.replace(/[(/{]/g, " ")}`.includes(` ${word}`);
}

/**
 * Whether a tiling search finds this tiling: by part of its name, geometry, family, or group, or
 * by the beginning of one of its search words. A name such as "#15 (3⁶; 3³.4²)" is a 2-uniform
 * tiling's published number, so "2-uniform #15" finds it, and so does "3^6"; "3u #4" is a
 * 3-uniform one's.
 * A geometry also answers to the names of a duplicate that was merged into it.
 *
 * Several words also find a tiling that has them apart, so "triangles squares" finds what has both.
 * That takes words with letters: in "3-uniform #5", the number alone would find other tilings.
 */
export function matchesTilingSearch(
    query: string,
    geometry: string,
    tiling: Pick<CompareTilingOption, "label" | "family" | "group" | "searchWords">,
): boolean {
    const { label } = tiling;
    const wanted = searchable(query.trim());
    const fullName = label.replace(/^#/, "2-uniform #").replace(/^3u #/, "3-uniform #");
    const names = [
        label,
        fullName,
        geometry,
        tiling.family,
        tiling.group,
        ...formerNames(geometry),
    ].map(searchable);
    const words = tiling.searchWords.map(searchable);
    if (names.some((name) => name.includes(wanted)) || words.some((word) => hasWord(word, wanted)))
        return true;
    const parts = query.trim().split(/\s+/).map(searchable);
    return parts.every(
        (part) => /[a-z]/.test(part) && [...names, ...words].some((text) => hasWord(text, part)),
    );
}

export function wallTilingPickerOptions(options: readonly CompareTilingOption[]): TopologyOption[] {
    return options.map((option) => ({
        value: option.geometry,
        label: option.label,
        group: option.group,
        order: option.order,
        family: option.family,
        previewKey: option.previewKey,
        renderKind: option.renderKind,
        sizingMode: option.sizingMode,
        searchWords: option.searchWords,
    }));
}

export function defaultComparisonSelection(options: readonly CompareTilingOption[]): Set<string> {
    const selection = new Set<string>();
    const seenFamilies = new Set<string>();
    for (const option of options) {
        if (option.family === "regular") selection.add(option.geometry);
        else if (!seenFamilies.has(option.family)) {
            seenFamilies.add(option.family);
            selection.add(option.geometry);
        }
    }
    return selection;
}
