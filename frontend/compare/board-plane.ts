/** The plane a board is a part of, whichever way its tiling goes on past the edge. */

import type { BoardCopies } from "../standalone/wall-copies.js";
import { createGridTiles } from "../standalone/wall-grids.js";
import {
    createRepeatingPlane,
    createTiledPlane,
    type WallPlane,
} from "../standalone/wall-plane.js";
import { createSplitTiles } from "../standalone/wall-splits.js";
import { createWindowTiles } from "../standalone/wall-windows.js";
import type { TopologyPreview } from "../types/domain.js";

/** Null when nothing is known of the tiling but its board. */
export function createPlane(
    preview: TopologyPreview,
    copies: BoardCopies | null,
): WallPlane | null {
    if (copies) {
        return createRepeatingPlane(preview, copies);
    }
    const tiles =
        createGridTiles(preview) ?? createWindowTiles(preview) ?? createSplitTiles(preview);
    return tiles && createTiledPlane(preview, tiles);
}
