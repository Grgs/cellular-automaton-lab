import type {
    BootstrappedAperiodicFamilyDefinition,
    BootstrappedFrontendDefaults,
    BootstrappedTopologyDefinition,
} from "./types/domain.js";
import type { PeriodicFaceTilingDescriptor } from "./types/rendering.js";

declare global {
    interface Window {
        APP_DEFAULTS: BootstrappedFrontendDefaults;
        APP_TOPOLOGIES: ReadonlyArray<BootstrappedTopologyDefinition>;
        APP_PERIODIC_FACE_TILINGS: ReadonlyArray<PeriodicFaceTilingDescriptor>;
        APP_APERIODIC_FAMILIES: ReadonlyArray<BootstrappedAperiodicFamilyDefinition>;
        /** True once the route in the address is on screen. */
        __appReady?: boolean;
        /** Milliseconds from the entry script to a ready app. */
        __appStartupMs?: number;
    }
}

export {};
