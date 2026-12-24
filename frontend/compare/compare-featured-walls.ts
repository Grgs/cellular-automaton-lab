/**
 * Featured walls: ready-made runs offered in the bar's Wall menu, from
 * config/featured-walls.json. They live apart from compare-options.ts so that
 * only the lazily loaded wall pays for them.
 */

// By name, so that the comment in the file stays out of the download.
import { walls } from "../../config/featured-walls.json";
import type { CompareRunConfig } from "./compare-run-link.js";

/** A ready-made wall, offered in the bar's Wall menu. */
export interface FeaturedWall {
    label: string;
    /** What to watch for, shown as the option's tooltip. */
    description: string;
    config: CompareRunConfig;
    /** Playback speed multiplier when the wall is chosen. */
    speed: number;
}

/**
 * Each wall was chosen in the browser for staying lively and showing one idea
 * at a glance; the Python tests check what each one claims. The first is the
 * wall a visitor lands on.
 */
export const FEATURED_WALLS: readonly FeaturedWall[] = walls.map(
    ({ label, description, speed, config }) => ({ label, description, speed, config }),
);

/** The featured wall `config` shows, if it is one. */
export function featuredWallFor(config: CompareRunConfig): FeaturedWall | null {
    return (
        FEATURED_WALLS.find(
            ({ config: featured }) =>
                featured.rule === config.rule &&
                (featured.pattern ?? "") === (config.pattern ?? "") &&
                // A named shape ignores the seed field.
                (featured.pattern || featured.seed === config.seed) &&
                featured.traversal === config.traversal &&
                featured.grid_size === config.grid_size &&
                config.board_sizes === undefined &&
                !config.corner_neighbors &&
                featured.geometries.length === config.geometries.length &&
                featured.geometries.every(
                    (geometry, index) => config.geometries[index] === geometry,
                ),
        ) ?? null
    );
}
