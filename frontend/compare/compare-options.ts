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

/** Which tiles count as neighbors; the square and triangle grids count corners either way. */
export const NEIGHBOR_OPTIONS: readonly TraversalOption[] = [
    { value: "", label: "Sharing an edge" },
    { value: "corners", label: "Touching at a corner too" },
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
    { value: "", label: "Draw your own…" },
    { value: "single", label: "Single cell" },
    { value: "blinker", label: "Blinker" },
    { value: "block", label: "Block" },
    { value: "glider", label: "Glider" },
    { value: "r-pentomino", label: "R-pentomino" },
    { value: "toad", label: "Toad" },
    { value: "acorn", label: "Acorn" },
];

/**
 * The wall a visitor lands on: an excitable wave on four deliberately different
 * tilings. The wave front bends to each geometry, which is the clearest one-glance
 * statement of what the app does. It is also the first featured wall.
 */
export const FEATURED_COMPARE_DEMO: CompareRunConfig = {
    seed: "",
    rule: "penrose-greenberg-hastings",
    traversal: "bfs",
    grid_size: 34,
    geometries: ["square", "trihexagonal-3-6-3-6", "penrose-p3-rhombs", "hat-monotile"],
    pattern: "r-pentomino",
};

/** Slow enough to follow the wave front around a cell. */
export const FEATURED_COMPARE_DEMO_SPEED = 0.5;

/**
 * A lively generation to rest on when the demo does not play by itself: the
 * latest whose rings still fit whole on a phone's boards.
 */
export const FEATURED_COMPARE_DEMO_STILL_FRAME = 5;
