import { runFlags, type BoardRun } from "./board-timeline.js";
import type { PatternPayload, SeedFilmstripResult, TopologyFilmstrip } from "../types/domain.js";

export const PATTERN_FORMAT = "cellular-automaton-lab-pattern";
export const PATTERN_VERSION = 5;

export function buildFilmstripCellsPattern(
    filmstrip: SeedFilmstripResult,
    tiling: TopologyFilmstrip,
    cells: Record<string, number>,
    run: BoardRun = "board",
): PatternPayload | null {
    if (!tiling.topology_spec) return null;
    return {
        format: PATTERN_FORMAT,
        version: PATTERN_VERSION,
        topology_spec: tiling.topology_spec,
        rule: filmstrip.rule_name,
        cells_by_id: cells,
        ...(filmstrip.corner_neighbors ? { corner_neighbors: true } : {}),
        ...runFlags(run),
    };
}
