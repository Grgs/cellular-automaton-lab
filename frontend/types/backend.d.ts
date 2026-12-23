import type {
    CellCountRule,
    FilmstripRequest,
    RulesResponse,
    SeedFilmstripResult,
    TopologyPreview,
    TopologyPreviewRequest,
} from "./domain.js";

export interface BackendRequestOptions {
    signal?: AbortSignal;
}

/** What the wall asks of the tilings Python exported; see `standalone/wall-backend.ts`. */
export interface SimulationBackend {
    getRules(): Promise<RulesResponse>;
    /** How to count each tiling's cells before a board is built; empty when unavailable. */
    getCellCounts(): Promise<Readonly<Record<string, CellCountRule>>>;
    requestFilmstrip(
        request: FilmstripRequest,
        options?: BackendRequestOptions,
    ): Promise<SeedFilmstripResult>;
    previewTopology(request: TopologyPreviewRequest): Promise<TopologyPreview>;
}
