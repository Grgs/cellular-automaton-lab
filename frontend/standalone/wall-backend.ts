/**
 * Answers comparison-wall requests from exported boards when it can, and hands
 * everything else to the Python runtime.
 */

import type { SimulationBackend } from "../types/controller.js";
import {
    filmstripGeometries,
    isWallBoard,
    isWallIndex,
    previewFromBoard,
    previewMatchesExport,
    runFilmstrip,
    type WallBoard,
    type WallIndex,
} from "./wall-engine.js";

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
    const boards = new Map<string, Promise<WallBoard | null>>();

    function loadBoard(geometry: string): Promise<WallBoard | null> {
        let pending = boards.get(geometry);
        if (!pending) {
            pending = fetchJson(`${dataUrl}${geometry}.json`)
                .then((board) => (isWallBoard(board, geometry) ? board : null))
                .catch(() => {
                    // Let a later request retry a failed download.
                    boards.delete(geometry);
                    return null;
                });
            boards.set(geometry, pending);
        }
        return pending;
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
                const loaded = await Promise.all(geometries.map(loadBoard));
                const ready = loaded.filter((board) => board !== null);
                const result = ready.length === loaded.length ? runFilmstrip(ready, request) : null;
                if (result) {
                    return result;
                }
            }
            return python.requestFilmstrip(request, options);
        },
        async previewTopology(request) {
            const index = await indexPromise;
            if (index && previewMatchesExport(index, request)) {
                const board = await loadBoard(request.geometry);
                const preview = board && previewFromBoard(board, request);
                if (preview) {
                    return preview;
                }
            }
            return python.previewTopology(request);
        },
    };
}
