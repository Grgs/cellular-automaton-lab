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
    dimensionFor,
    filmstripGeometries,
    isWallIndex,
    isWallTiling,
    previewDimension,
    previewFromBoard,
    previewIsExported,
    runFilmstrip,
    summarizeAnalysis,
    type WallBoard,
    type WallIndex,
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

    function loadTiling(geometry: string): Promise<WallTilingHeader | null> {
        let pending = tilings.get(geometry);
        if (!pending) {
            pending = fetchJson(`${dataUrl}${geometry}.json`)
                .then((tiling) => (isWallTiling(tiling, geometry) ? tiling : null))
                .catch(() => {
                    // Let a later request retry a failed download.
                    tilings.delete(geometry);
                    return null;
                });
            tilings.set(geometry, pending);
        }
        return pending;
    }

    function buildBoard(tiling: WallTilingHeader, dimension: number): WallBoard {
        const key = `${tiling.geometry}:${dimension}`;
        const board = boards.get(key) ?? boardAt(tiling, dimension);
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
            const result =
                tiling &&
                analyzeBoard(
                    index,
                    buildBoard(tiling, dimensionFor(tiling, request.grid_size ?? 0)),
                    request,
                );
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
                const ready = loaded.filter((tiling) => tiling !== null);
                if (ready.length === loaded.length) {
                    const gridSize = request.grid_size ?? 0;
                    const result = runFilmstrip(
                        index,
                        ready.map((tiling) => buildBoard(tiling, dimensionFor(tiling, gridSize))),
                        request,
                    );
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
            const dimension = tiling && previewDimension(tiling, request);
            if (tiling && dimension !== null) {
                const preview = previewFromBoard(buildBoard(tiling, dimension), request);
                if (preview) {
                    return preview;
                }
            }
            return python.previewTopology(request);
        },
    };
}
