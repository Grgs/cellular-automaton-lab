/**
 * Answers the wall's requests from the tilings Python exported at build time.
 * A request outside the export is refused with a reason the wall shows.
 */

import type { SimulationBackend } from "../types/backend.js";
import type { FilmstripRequest } from "../types/domain.js";
import { boardAt, touchingNeighbors } from "./wall-boards.js";
import {
    boardSizeFor,
    filmstripGeometries,
    isWallIndex,
    isWallTiling,
    previewFromBoard,
    previewIsExported,
    previewSize,
    runFilmstrip,
    stepperFor,
    tilingFileFor,
    type WallBoard,
    type WallIndex,
    type WallSize,
    type WallTilingHeader,
} from "./wall-engine.js";

// Two full walls, so replays and previews reuse their boards.
const MAX_CACHED_CELLS = 50_000;

async function fetchJson(url: string): Promise<unknown> {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Could not load ${url} (${response.status}).`);
    }
    return response.json();
}

const UNREADABLE_EXPORT = "The tilings could not be downloaded. Check the connection and reload.";

/** Why the export cannot answer a run. */
function refusal(index: WallIndex | null, request: FilmstripRequest): Error {
    if (!index) {
        return new Error(UNREADABLE_EXPORT);
    }
    const rule = index.rules.find(({ name }) => name === request.rule);
    if (!stepperFor(request.rule ?? "")) {
        return new Error(`${rule?.display_name ?? request.rule ?? "This rule"} does not run here.`);
    }
    return new Error("These boards are larger or deeper than the wall can run.");
}

export function createWallBackend(dataUrl: string): SimulationBackend {
    let indexPromise: Promise<WallIndex | null> | null = null;
    /** The export's index; null, and asked for again next time, when it is missing or outdated. */
    function wallIndex(): Promise<WallIndex | null> {
        indexPromise ??= fetchJson(`${dataUrl}index.json`)
            .then((index) => (isWallIndex(index) ? index : null))
            .catch(() => null)
            .then((index) => {
                if (!index) {
                    indexPromise = null;
                }
                return index;
            });
        return indexPromise;
    }
    // Start the download before the wall asks.
    void wallIndex();
    const tilings = new Map<string, Promise<WallTilingHeader | null>>();
    const boards = new Map<string, WallBoard>();
    const touching = new WeakMap<WallBoard, number[][]>();

    function loadFile(name: string, geometry: string): Promise<WallTilingHeader | null> {
        let pending = tilings.get(name);
        if (!pending) {
            pending = fetchJson(`${dataUrl}${name}.json`)
                .then((tiling) => (isWallTiling(tiling, geometry) ? tiling : null))
                .catch(() => {
                    // Let a later request retry a failed download.
                    tilings.delete(name);
                    return null;
                });
            tilings.set(name, pending);
        }
        return pending;
    }

    function loadTiling(geometry: string): Promise<WallTilingHeader | null> {
        return loadFile(geometry, geometry);
    }

    /** The board of this size, from the tiling's own file or one of its other patch depths. */
    async function buildBoard(tiling: WallTilingHeader, size: WallSize): Promise<WallBoard | null> {
        const file = tilingFileFor(tiling, size);
        const source = file === tiling.geometry ? tiling : await loadFile(file, tiling.geometry);
        if (!source) {
            return null;
        }
        const key = `${file}:${size.width}:${size.height}`;
        const board = boards.get(key) ?? boardAt(source, size);
        // Re-adding moves the board to the end, so the first key is the oldest.
        boards.delete(key);
        boards.set(key, board);
        let cached = 0;
        for (const { cells } of boards.values()) {
            cached += cells.length;
        }
        for (const [oldest, { cells }] of boards) {
            if (cached <= MAX_CACHED_CELLS) {
                break;
            }
            boards.delete(oldest);
            cached -= cells.length;
        }
        return board;
    }

    /** The board as a request sees it: its neighbors share an edge, or a corner too. */
    function withNeighbors(board: WallBoard, cornersToo: boolean | undefined): WallBoard {
        if (!cornersToo) {
            return board;
        }
        const neighbors = touching.get(board) ?? touchingNeighbors(board);
        touching.set(board, neighbors);
        return { ...board, neighbors };
    }

    return {
        async getRules() {
            const index = await wallIndex();
            if (!index) {
                throw new Error(UNREADABLE_EXPORT);
            }
            return { rules: index.rules };
        },
        async getCellCounts() {
            return (await wallIndex())?.cells ?? {};
        },
        async requestFilmstrip(request) {
            const index = await wallIndex();
            const geometries = index && filmstripGeometries(index, request);
            if (geometries) {
                const loaded = await Promise.all(geometries.map(loadTiling));
                const built = await Promise.all(
                    loaded.map((tiling) => {
                        const size = tiling && boardSizeFor(tiling, request);
                        return size ? buildBoard(tiling, size) : null;
                    }),
                );
                const ready = built
                    .filter((board) => board !== null)
                    .map((board) => withNeighbors(board, request.corner_neighbors));
                if (ready.length === loaded.length) {
                    const result = runFilmstrip(index, ready, request);
                    if (result) {
                        return result;
                    }
                }
            }
            throw refusal(index, request);
        },
        async previewTopology(request) {
            const index = await wallIndex();
            const tiling =
                index && previewIsExported(index, request)
                    ? await loadTiling(request.geometry)
                    : null;
            const size = tiling && previewSize(tiling, request);
            const board = size && (await buildBoard(tiling, size));
            if (board) {
                const preview = previewFromBoard(
                    withNeighbors(board, request.corner_neighbors),
                    request,
                );
                if (preview) {
                    const { repeats, grids, windows, splits } = board;
                    return {
                        ...preview,
                        ...(repeats ? { repeats } : {}),
                        ...(grids ? { grids } : {}),
                        ...(windows ? { windows } : {}),
                        ...(splits ? { splits } : {}),
                        ...(request.corner_neighbors ? { corner_neighbors: true as const } : {}),
                    };
                }
            }
            throw new Error(
                index ? "This board is larger than the wall can show." : UNREADABLE_EXPORT,
            );
        },
    };
}
