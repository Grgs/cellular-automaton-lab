import type {
    CompareRequest,
    FilmstripRequest,
    RulesResponse,
    SeedComparisonResult,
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
    compareSeed(
        request: CompareRequest,
        options?: BackendRequestOptions,
    ): Promise<SeedComparisonResult>;
    requestFilmstrip(
        request: FilmstripRequest,
        options?: BackendRequestOptions,
    ): Promise<SeedFilmstripResult>;
    previewTopology(request: TopologyPreviewRequest): Promise<TopologyPreview>;
}
