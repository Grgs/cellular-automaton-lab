/**
 * Answers comparison-wall requests from exported tilings when it can, and hands
 * everything else to the Python runtime.
 */

import type { SimulationBackend } from "../types/controller.js";
import type {
    CompareRequest,
    SeedComparisonResult,
    TopologyComparisonResultPayload,
} from "../types/domain.js";
import { boardAt } from "./wall-boards.js";
import {
    analysisGeometries,
    analyzeBoard,
    boardSizeFor,
    filmstripGeometries,
    isWallIndex,
    isWallTiling,
    previewFromBoard,
    previewIsExported,
    previewSize,
    runFilmstrip,
    summarizeAnalysis,
    tilingFileFor,
    type WallBoard,
    type WallIndex,
    type WallSize,
    type WallTilingHeader,
} from "./wall-engine.js";

// Two full walls, so replays and previews reuse their boards.
const MAX_CACHED_BOARDS = 12;

async function fetchJson(url: string): Promise<unknown> {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Could not load ${url} (${response.status}).`);
    }
    return response.json();
}

export function createWallBackend(python: SimulationBackend, dataUrl: string): SimulationBackend {
    // A missing or outdated export is not fatal: resolve to null and use Python.
    const indexPromise: Promise<WallIndex | null> = fetchJson(`${dataUrl}index.json`)
        .then((index) => (isWallIndex(index) ? index : null))
        .catch(() => null);
    const tilings = new Map<string, Promise<WallTilingHeader | null>>();
    const boards = new Map<string, WallBoard>();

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
        const [oldest] = boards.keys();
        if (boards.size > MAX_CACHED_BOARDS && oldest !== undefined) {
            boards.delete(oldest);
        }
        return board;
    }

    /** Analyze tiling by tiling, letting the page draw in between; null if Python must do it. */
    async function analyze(
        index: WallIndex,
        request: CompareRequest,
        signal: AbortSignal | undefined,
    ): Promise<SeedComparisonResult | null> {
        const geometries = analysisGeometries(index, request);
        if (!geometries) {
            return null;
        }
        const loaded = await Promise.all(geometries.map(loadTiling));
        const results: TopologyComparisonResultPayload[] = [];
        for (const tiling of loaded) {
            signal?.throwIfAborted();
            const size = tiling && boardSizeFor(tiling, request);
            const board = size && (await buildBoard(tiling, size));
            const result = board && analyzeBoard(index, board, request);
            if (!result) {
                return null;
            }
            results.push(result);
            await new Promise((resolve) => setTimeout(resolve));
        }
        return summarizeAnalysis(request, results);
    }

    return {
        ...python,
        async getRules() {
            const index = await indexPromise;
            return index ? { rules: index.rules } : python.getRules();
        },
        async requestFilmstrip(request, options) {
            const index = await indexPromise;
            const geometries = index && filmstripGeometries(index, request);
            if (geometries) {
                const loaded = await Promise.all(geometries.map(loadTiling));
                const built = await Promise.all(
                    loaded.map((tiling) => {
                        const size = tiling && boardSizeFor(tiling, request);
                        return size ? buildBoard(tiling, size) : null;
                    }),
                );
                const ready = built.filter((board) => board !== null);
                if (ready.length === loaded.length) {
                    const result = runFilmstrip(index, ready, request);
                    if (result) {
                        return result;
                    }
                }
            }
            return python.requestFilmstrip(request, options);
        },
        async compareSeed(request, options) {
            const index = await indexPromise;
            const analysis = index && (await analyze(index, request, options?.signal));
            return analysis ?? python.compareSeed(request, options);
        },
        async previewTopology(request) {
            const index = await indexPromise;
            const tiling =
                index && previewIsExported(index, request)
                    ? await loadTiling(request.geometry)
                    : null;
            const size = tiling && previewSize(tiling, request);
            const board = size && (await buildBoard(tiling, size));
            if (board) {
                const preview = previewFromBoard(board, request);
                if (preview) {
                    return preview;
                }
            }
            return python.previewTopology(request);
        },
    };
}
