import type {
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
    requestFilmstrip(
        request: FilmstripRequest,
        options?: BackendRequestOptions,
    ): Promise<SeedFilmstripResult>;
    previewTopology(request: TopologyPreviewRequest): Promise<TopologyPreview>;
}
