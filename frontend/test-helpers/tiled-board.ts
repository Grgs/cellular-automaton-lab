/** A small board of a tiling that never repeats, and the plane it is a part of. */

import { createGridTiles } from "../standalone/wall-grids.js";
import { createTiledPlane, type TiledPlane } from "../standalone/wall-plane.js";
import type { TilingGrids, TopologyPreview } from "../types/domain.js";

/** The seven-fold rhombs, as Python exports them. */
const SEVEN_FOLD: TilingGrids = {
    symmetry: 7,
    offsets: [0.05, 0.13, 0.24, 0.38, 0.51, 0.63, 0.79],
    tiles: [
        ["h7thin", "thin"],
        ["h7med", "medium"],
        ["h7wide", "wide"],
    ],
};

/** Penrose P3, whose ids count lines. */
export const PENROSE_GRIDS: TilingGrids = {
    symmetry: -5,
    offsets: [0.2, 0.2, 0.2, 0.2, 0.2],
    tiles: [
        ["rn", "thin-rhomb"],
        ["rt", "thick-rhomb"],
    ],
    ids_count_lines: true,
};

/** The tiles whose centers are up to this far from the middle, each way. */
export function tiledPreview(reach = 6, grids = SEVEN_FOLD): TopologyPreview {
    const tiles = createGridTiles({ cells: [], grids })!;
    const keys = tiles.keysIn({ x: -reach, y: -reach, width: 2 * reach, height: 2 * reach });
    const indexes = new Map(keys.map((key, index) => [key, index]));
    return {
        center: { x: 0, y: 0 },
        topology_spec: { width: 0, height: 0 },
        cells: keys.map((key) => ({
            id: tiles.idOf(key),
            kind: tiles.kindOf(key),
            center: tiles.centerOf(key),
            vertices: tiles.outlineOf(key),
        })),
        neighbors: keys.map((key) =>
            tiles.neighborsOf(key).flatMap((neighbor) => indexes.get(neighbor) ?? []),
        ),
        grids,
    } as unknown as TopologyPreview;
}

export function tiledSetup(
    cornersToo = false,
    grids = SEVEN_FOLD,
): { preview: TopologyPreview; plane: TiledPlane } {
    const preview: TopologyPreview = {
        ...tiledPreview(6, grids),
        ...(cornersToo ? { corner_neighbors: true } : {}),
    };
    return { preview, plane: createTiledPlane(preview, createGridTiles(preview)!) };
}
