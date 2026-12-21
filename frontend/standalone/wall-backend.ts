/**
 * Answers the wall's requests from the tilings Python exported at build time.
 * A request outside the export is refused with a reason the wall shows.
 */

import type { SimulationBackend } from "../types/backend.js";
import type {
    CompareRequest,
    FilmstripRequest,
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
    stepperFor,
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

const UNREADABLE_EXPORT = "The tilings could not be downloaded. Check the connection and reload.";

/** Why the export cannot answer a run or an analysis. */
function refusal(index: WallIndex | null, request: FilmstripRequest | CompareRequest): Error {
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

    /** Analyze tiling by tiling, letting the page draw in between; null if the export cannot. */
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
        async getRules() {
            const index = await wallIndex();
            if (!index) {
                throw new Error(UNREADABLE_EXPORT);
            }
            return { rules: index.rules };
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
                const ready = built.filter((board) => board !== null);
                if (ready.length === loaded.length) {
                    const result = runFilmstrip(index, ready, request);
                    if (result) {
                        return result;
                    }
                }
            }
            throw refusal(index, request);
        },
        async compareSeed(request, options) {
            const index = await wallIndex();
            const analysis = index && (await analyze(index, request, options?.signal));
            if (!analysis) {
                throw refusal(index, request);
            }
            return analysis;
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
                const preview = previewFromBoard(board, request);
                if (preview) {
                    return preview;
                }
            }
            throw new Error(
                index ? "This board is larger than the wall can show." : UNREADABLE_EXPORT,
            );
        },
    };
}
