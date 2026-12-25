/** Cells to put on an enlarged board at once: ready-made patterns and random fills. */

import { buildPresetSeed, listAvailablePresets } from "../presets.js";
import { regularCellId } from "../regular-cell-id.js";
import type {
    CellIdentifier,
    CellStateDefinition,
    PresetMetadata,
    TopologyFilmstrip,
} from "../types/domain.js";
import type { SparseCells } from "./board-timeline.js";

export function boardPatterns(
    ruleName: string,
    { geometry, topology_spec: { width, height } }: TopologyFilmstrip,
): PresetMetadata[] {
    return listAvailablePresets(ruleName, geometry, width, height);
}

export function boardPatternCells(
    ruleName: string,
    { geometry, topology_spec: { width, height } }: TopologyFilmstrip,
    presetId: string,
): SparseCells {
    return Object.fromEntries(
        buildPresetSeed({ ruleName, geometry, width, height, presetId }).map(({ x, y, state }) => [
            regularCellId(x, y),
            state,
        ]),
    );
}

/** Light cells at random: half of them, or a fifth where a wave needs room to spread. */
export function randomCells(
    { cells }: { cells: readonly CellIdentifier[] },
    states: readonly CellStateDefinition[],
    random: () => number = Math.random,
): SparseCells {
    const share = states.length > 2 ? 0.2 : 0.5;
    return Object.fromEntries(cells.flatMap(({ id }) => (random() < share ? [[id, 1]] : [])));
}
