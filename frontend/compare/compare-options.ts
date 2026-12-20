import type { CompareRunConfig } from "./compare-run-link.js";

export interface TraversalOption {
    value: string;
    label: string;
}

/** Mirrors backend.simulation.seeding.traversal.TRAVERSALS. */
export const TRAVERSAL_OPTIONS: readonly TraversalOption[] = [
    { value: "bfs", label: "BFS rings (universal)" },
    { value: "row-major", label: "Row-major (grid-like)" },
];

export interface SeedShapeOption {
    value: string;
    label: string;
}

/**
 * Seed source: "" is the bit-string seed (pad/preview); the rest mirror
 * backend.simulation.seeding.shapes.NAMED_PATTERNS — recognisable shapes placed
 * geometrically on each tiling (Policy A).
 */
export const SEED_SHAPE_OPTIONS: readonly SeedShapeOption[] = [
    { value: "", label: "Bits (draw / type)" },
    { value: "single", label: "Shape: single cell" },
    { value: "blinker", label: "Shape: blinker" },
    { value: "block", label: "Shape: block" },
    { value: "glider", label: "Shape: glider" },
    { value: "r-pentomino", label: "Shape: R-pentomino" },
    { value: "toad", label: "Shape: toad" },
    { value: "acorn", label: "Shape: acorn" },
];

/**
 * The wall a visitor lands on: an excitable wave on four deliberately different
 * tilings. The wave front bends to each geometry, which is the clearest one-glance
 * statement of what the app does.
 */
export const FEATURED_COMPARE_DEMO: CompareRunConfig = {
    seed: "",
    rule: "penrose-greenberg-hastings",
    traversal: "bfs",
    grid_size: 22,
    geometries: ["square", "trihexagonal-3-6-3-6", "penrose-p3-rhombs", "hat-monotile"],
    pattern: "r-pentomino",
};

/** Slow enough to follow the wave front around a cell. */
export const FEATURED_COMPARE_DEMO_SPEED = 0.5;

/** A lively generation to rest on when reduced-motion disables autoplay. */
export const FEATURED_COMPARE_DEMO_STILL_FRAME = 8;
