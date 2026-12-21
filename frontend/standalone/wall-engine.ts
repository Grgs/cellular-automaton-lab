/**
 * Runs comparison-wall boards in the browser from data Python exported.
 *
 * Python builds and verifies every tiling; this module only steps rules over
 * the exported adjacency and must match the Python engine exactly. The parity
 * test runs this file directly in Node, so keep its imports type-only.
 */

import type {
    BoardSize,
    CompareRequest,
    FilmstripRequest,
    RuleDefinition,
    SeedComparisonResult,
    SeedFilmstripResult,
    TopologyComparisonResultPayload,
    TopologyFilmstrip,
    TopologyPreview,
    TopologyPreviewRequest,
    TopologySpec,
} from "../types/domain.js";

const WALL_DATA_VERSION = 4;
// Bounds and defaults mirror backend/simulation/seeding; requests outside them go to Python.
const DEFAULT_FRAMES = 60;
const MAX_FRAMES = 240;
const MAX_TILINGS = 6;
const DEFAULT_STEPS = 50;
const MAX_STEPS = 500;
// An analysis is degenerate when most tilings die out before this generation.
const EARLY_EXTINCTION_STEPS = 10;
const MAX_SEED_LENGTH = 10000;
// The sizes and cell count a board of its own size may have; mirrors Python's limits.
const OWN_SIZES = [3, 250] as const;
const MAX_BOARD_CELLS = 10000;

export interface WallIndex {
    version: number;
    /** Smallest and largest grid size a comparison accepts. */
    grid_sizes: [number, number];
    geometries: string[];
    rules: RuleDefinition[];
    /** Cells each named seed asks for; a small board can light fewer. */
    pattern_sizes: Record<string, number>;
}

export interface WallTilingHeader {
    version: number;
    geometry: string;
    tiling_family: string;
    family: string;
    label: string;
    topology_spec: TopologySpec;
    /** Smallest and largest board; grid sizes beyond them are clamped. */
    dimensions: [number, number];
    /** A patch tiling's shallowest and deepest exported patch; see `tilingFileFor`. */
    patch_depths?: [number, number];
}

export interface WallBoard extends WallTilingHeader {
    topology_revision: string;
    kinds: string[];
    /** Per cell: id, kind index, then center and vertices as x, y pairs. */
    cells: [string, number, ...number[]][];
    neighbors: number[][];
    orders: Record<string, number[]>;
    shapes: Record<string, number[]>;
}

/** A board's size in repeating units, and a patch tiling's depth when not the usual one. */
export interface WallSize {
    width: number;
    height: number;
    patch_depth?: number;
}

/** What a rule reads from a board. */
export type StepBoard = Pick<WallBoard, "cells" | "kinds" | "neighbors">;
export type Stepper = (cells: Uint8Array, board: StepBoard) => Uint8Array;
/** Neighbor counts that bring a dead cell to life, and that keep a live one. */
type Thresholds = readonly [births: readonly number[], survives: readonly number[]];

/** Total lookup for indexes the exporter guarantees to be in range. */
function at(cells: Uint8Array, index: number): number {
    return cells[index] ?? 0;
}

function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
    return Object.hasOwn(record, key) ? record[key] : undefined;
}

function liveNeighbors(cells: Uint8Array, neighbors: readonly number[] | undefined): number {
    let live = 0;
    for (const neighbor of neighbors ?? []) {
        live += at(cells, neighbor) === 0 ? 0 : 1;
    }
    return live;
}

function lifeLike(births: readonly number[], survives: readonly number[]): Stepper {
    return (cells, { neighbors }) =>
        cells.map((state, index) =>
            (state === 1 ? survives : births).includes(liveNeighbors(cells, neighbors[index]))
                ? 1
                : 0,
        );
}

/** Life whose thresholds depend on the cell's shape; `fallback` covers every other shape. */
function mixedLife(fallback: Thresholds, byKind: Readonly<Record<string, Thresholds>>): Stepper {
    return (cells, { cells: rows, kinds, neighbors }) => {
        const thresholds = kinds.map((kind) => own(byKind, kind) ?? fallback);
        return cells.map((state, index) => {
            const [births, survives] = thresholds[rows[index]?.[1] ?? 0] ?? fallback;
            const live = liveNeighbors(cells, neighbors[index]);
            return (state === 1 ? survives : births).includes(live) ? 1 : 0;
        });
    };
}

const greenbergHastings: Stepper = (cells, { neighbors }) =>
    cells.map((state, index) => {
        if (state === 1 || state === 2) {
            return state + 1;
        }
        if (state !== 0) {
            return 0;
        }
        return (neighbors[index] ?? []).some((neighbor) => at(cells, neighbor) === 1) ? 1 : 0;
    });

const wireworld: Stepper = (cells, { neighbors }) =>
    cells.map((state, index) => {
        if (state === 1 || state === 2) {
            return state + 1;
        }
        if (state !== 3) {
            return 0;
        }
        let heads = 0;
        for (const neighbor of neighbors[index] ?? []) {
            heads += at(cells, neighbor) === 1 ? 1 : 0;
        }
        return heads === 1 || heads === 2 ? 1 : 3;
    });

const B2: Thresholds = [[2], [2, 3]];
const B3: Thresholds = [[3], [2, 3]];
const B34: Thresholds = [
    [3, 4],
    [2, 3],
];
const B23: Thresholds = [
    [2, 3],
    [2, 3],
];
const B234: Thresholds = [
    [2, 3, 4],
    [2, 3],
];

/** The rules that need only adjacency and cell shapes. Every other rule runs in Python. */
const STEPPERS: Readonly<Record<string, Stepper>> = {
    "archlife-3-12-12": mixedLife(B34, { triangle: B2 }),
    "archlife-3-3-3-4-4": mixedLife(B23, { triangle: B2 }),
    "archlife-3-3-4-3-4": mixedLife(B3, { triangle: B2 }),
    "archlife-3-4-6-4": mixedLife(B3, { triangle: B2, square: B2 }),
    "archlife-4-6-12": mixedLife(B34, { square: B2, hexagon: B3 }),
    archlife488: mixedLife(B3, { square: B2 }),
    conway: lifeLike([3], [2, 3]),
    hexlife: lifeLike([2], [3, 4]),
    highlife: lifeLike([3, 6], [2, 3]),
    "kagome-life": mixedLife(B234, {
        triangle: B2,
        "triangle-down": B2,
        "triangle-up": B2,
    }),
    "life-b2-s23": lifeLike([2], [2, 3]),
    "penrose-greenberg-hastings": greenbergHastings,
    trilife: lifeLike([4], [3, 4, 5]),
    wireworld,
};

/** The browser's implementation of a rule; undefined when only Python has one. */
export function stepperFor(ruleName: string): Stepper | undefined {
    return own(STEPPERS, ruleName);
}

export function isWallIndex(value: unknown): value is WallIndex {
    const index = value as Partial<WallIndex> | null;
    return (
        index?.version === WALL_DATA_VERSION &&
        Array.isArray(index.grid_sizes) &&
        Array.isArray(index.geometries) &&
        Array.isArray(index.rules) &&
        typeof index.pattern_sizes === "object"
    );
}

export function isWallTiling(value: unknown, geometry: string): value is WallTilingHeader {
    const tiling = value as Partial<WallTilingHeader> | null;
    return tiling?.version === WALL_DATA_VERSION && tiling.geometry === geometry;
}

function acceptsGridSize(index: WallIndex, gridSize: number | undefined): boolean {
    const [smallest, largest] = index.grid_sizes;
    return (
        gridSize !== undefined &&
        Number.isInteger(gridSize) &&
        gridSize >= smallest &&
        gridSize <= largest
    );
}

/** The board a comparison uses for this tiling at this grid size. */
function sizeForGrid(tiling: WallTilingHeader, gridSize: number): WallSize {
    const [smallest, largest] = tiling.dimensions;
    const dimension = Math.min(Math.max(gridSize, smallest), largest);
    return { width: dimension, height: dimension };
}

/** Whether a patch tiling has a file at this depth. */
function hasPatchDepth(tiling: WallTilingHeader, depth: number | undefined): boolean {
    const [shallowest, deepest] = tiling.patch_depths ?? [];
    return (
        depth !== undefined &&
        Number.isInteger(depth) &&
        shallowest !== undefined &&
        deepest !== undefined &&
        depth >= shallowest &&
        depth <= deepest
    );
}

/** Keep a patch depth that is not the one in the tiling's own file. */
function withDepth(tiling: WallTilingHeader, size: WallSize, depth: number | undefined): WallSize {
    return tiling.topology_spec.sizing_mode === "patch_depth" &&
        depth !== undefined &&
        depth !== tiling.topology_spec.patch_depth
        ? { ...size, patch_depth: depth }
        : size;
}

/**
 * The export file holding a board of this size. A patch tiling's own file is at
 * the depth a comparison uses, and each other depth is in a file of its own;
 * mirrors `patch_file_name` in tools/standalone_wall_data.py.
 */
export function tilingFileFor(tiling: WallTilingHeader, size: WallSize): string {
    return size.patch_depth === undefined
        ? tiling.geometry
        : `${tiling.geometry}.depth-${size.patch_depth}`;
}

/** Whether this tiling's export can give a board of its own size. */
function fitsOwnSize(tiling: WallTilingHeader, { width, height, patch_depth }: BoardSize): boolean {
    const [smallest, largest] = OWN_SIZES;
    if (
        ![width, height].every(
            (side) => Number.isInteger(side) && side >= smallest && side <= largest,
        )
    ) {
        return false;
    }
    if (tiling.topology_spec.sizing_mode === "patch_depth") {
        return hasPatchDepth(tiling, patch_depth);
    }
    const faces = "faces" in tiling && Array.isArray(tiling.faces) ? tiling.faces.length : 1;
    const perUnit = "checkerboard" in tiling && tiling.checkerboard === true ? 1 : faces;
    return (
        width * height * perUnit <= MAX_BOARD_CELLS &&
        Math.min(width, height) >= tiling.dimensions[0]
    );
}

/** The size of a tiling's board in a run; null when only Python can build it. */
export function boardSizeFor(
    tiling: WallTilingHeader,
    request: FilmstripRequest | CompareRequest,
): WallSize | null {
    const size = own(request.board_sizes ?? {}, tiling.geometry);
    if (!size) {
        return sizeForGrid(tiling, request.grid_size ?? 0);
    }
    return fitsOwnSize(tiling, size)
        ? withDepth(tiling, { width: size.width, height: size.height }, size.patch_depth)
        : null;
}

function isCountWithin(value: number, largest: number): boolean {
    return Number.isInteger(value) && value >= 1 && value <= largest;
}

/** Whether a rule is meant for a tiling; Python decides what any other pairing does. */
function ruleSuits(index: WallIndex, ruleName: string, geometry: string): boolean {
    const rule = index.rules.find(({ name }) => name === ruleName);
    return rule?.compatible_tiling_families?.includes(geometry) ?? true;
}

/** The distinct tilings a run needs, or null when only Python can answer it. */
function runGeometries(
    index: WallIndex,
    request: FilmstripRequest | CompareRequest,
): string[] | null {
    const geometries = [...new Set(request.geometries)];
    const supported =
        (Boolean(request.pattern) || request.seed.trim() !== "") &&
        request.seed.length <= MAX_SEED_LENGTH &&
        own(STEPPERS, request.rule ?? "") !== undefined &&
        acceptsGridSize(index, request.grid_size) &&
        geometries.length >= 1 &&
        geometries.every(
            (geometry) =>
                index.geometries.includes(geometry) &&
                ruleSuits(index, request.rule ?? "", geometry),
        );
    return supported ? geometries : null;
}

/** The tilings a filmstrip needs, or null when only Python can answer it. */
export function filmstripGeometries(index: WallIndex, request: FilmstripRequest): string[] | null {
    return request.geometries.length <= MAX_TILINGS &&
        isCountWithin(request.frames ?? DEFAULT_FRAMES, MAX_FRAMES)
        ? runGeometries(index, request)
        : null;
}

/** The tilings an analysis needs, or null when only Python can answer it. */
export function analysisGeometries(index: WallIndex, request: CompareRequest): string[] | null {
    return isCountWithin(request.steps ?? DEFAULT_STEPS, MAX_STEPS)
        ? runGeometries(index, request)
        : null;
}

function cellId(board: WallBoard, index: number): string {
    return board.cells[index]?.[0] ?? "";
}

function sparseStates(board: WallBoard, cells: Uint8Array): Record<string, number> {
    const sparse: Record<string, number> = {};
    cells.forEach((state, index) => {
        if (state !== 0) {
            sparse[cellId(board, index)] = state;
        }
    });
    return sparse;
}

interface Generation {
    cells: Uint8Array;
    /** Set from the first generation that repeats an earlier one. */
    period: number | null;
}

/** Yield the seeded board, then up to `steps` generations. */
function* generationsOf(
    board: WallBoard,
    step: Stepper,
    litCells: readonly SeededCell[],
    steps: number,
): Generator<Generation> {
    let cells = new Uint8Array(board.cells.length);
    for (const [index, state] of litCells) {
        cells[index] = state;
    }
    const seen = new Map<string, number>();
    let period: number | null = null;
    for (let generation = 0; generation <= steps; generation += 1) {
        if (generation > 0) {
            cells = new Uint8Array(step(cells, board));
        }
        if (period === null) {
            const key = cells.join("");
            const repeatedAt = seen.get(key);
            if (repeatedAt === undefined) {
                seen.set(key, generation);
            } else {
                period = generation - repeatedAt;
            }
        }
        yield { cells, period };
    }
}

/** A cell index and the non-zero state its seed gives it. */
type SeededCell = readonly [cell: number, state: number];

interface SeededCells {
    order: readonly number[];
    lit: readonly SeededCell[];
    note: string | null;
}

function seedBits(seed: string): string {
    return seed.replace(/[^0-9]/g, "");
}

/** Where a request's seed lands; null if the traversal or named seed is unknown. */
function seedOn(
    index: WallIndex,
    board: WallBoard,
    request: FilmstripRequest | CompareRequest,
): SeededCells | null {
    const bits = seedBits(request.seed);
    const order = own(board.orders, request.traversal || "bfs");
    const states = index.rules.find(({ name }) => name === request.rule)?.states ?? [];
    const lit: SeededCell[] | undefined = request.pattern
        ? own(board.shapes, request.pattern)?.map((cell) => [cell, 1])
        : order?.flatMap((cell, position): SeededCell[] => {
              const digit = Number(bits[position] ?? 0);
              // A digit the rule has no state for is simply a live cell.
              const state = states.some(({ value }) => value === digit) ? digit : 1;
              return digit === 0 ? [] : [[cell, state]];
          });
    if (!order || !lit) {
        return null;
    }
    const truncated = !request.pattern && bits.length > board.cells.length;
    return { order, lit, note: truncated ? "seed-truncated" : null };
}

function runBoard(
    board: WallBoard,
    step: Stepper,
    { order, lit, note }: SeededCells,
    frameCount: number,
): TopologyFilmstrip {
    const frames: Record<string, number>[] = [];
    let extinctionStep: number | null = null;
    let period: number | null = null;
    for (const generation of generationsOf(board, step, lit, frameCount - 1)) {
        // A filmstrip that starts empty has not died out until it is stepped.
        if (
            extinctionStep === null &&
            frames.length > 0 &&
            generation.cells.every((state) => state === 0)
        ) {
            extinctionStep = frames.length;
        }
        frames.push(sparseStates(board, generation.cells));
        period = generation.period;
    }
    return {
        geometry: board.geometry,
        tiling_family: board.tiling_family,
        family: board.family,
        label: board.label,
        cell_count: board.cells.length,
        topology_spec: board.topology_spec,
        frames,
        extinction_step: extinctionStep,
        period,
        note,
        seed_order: order.map((index) => cellId(board, index)),
    };
}

/** Run a request accepted by `filmstripGeometries`; null if its seed is unknown. */
export function runFilmstrip(
    index: WallIndex,
    boards: readonly WallBoard[],
    request: FilmstripRequest,
): SeedFilmstripResult | null {
    const rule = request.rule ?? "";
    const step = own(STEPPERS, rule);
    const frameCount = request.frames ?? DEFAULT_FRAMES;
    if (!step) {
        return null;
    }
    const tilings: TopologyFilmstrip[] = [];
    for (const board of boards) {
        const seeded = seedOn(index, board, request);
        if (!seeded) {
            return null;
        }
        tilings.push(runBoard(board, step, seeded, frameCount));
    }
    return {
        rule_name: rule,
        seed: request.seed,
        traversal: request.traversal || "bfs",
        frame_count: frameCount,
        grid_size: request.grid_size ?? 0,
        tilings,
    };
}

function classify(finalPopulation: number, period: number | null): string {
    if (finalPopulation === 0) {
        return "extinct";
    }
    if (period === null) {
        return "unsettled";
    }
    return period === 1 ? "still-life" : `oscillator-p${period}`;
}

/** Analyze one tiling of a request accepted by `analysisGeometries`; null if its seed is unknown. */
export function analyzeBoard(
    index: WallIndex,
    board: WallBoard,
    request: CompareRequest,
): TopologyComparisonResultPayload | null {
    const step = own(STEPPERS, request.rule ?? "");
    const seeded = seedOn(index, board, request);
    const seedSize = request.pattern
        ? own(index.pattern_sizes, request.pattern)
        : seedBits(request.seed).length;
    if (!step || !seeded || seedSize === undefined) {
        return null;
    }
    const population: number[] = [];
    const changeRate: number[] = [];
    let previous: Uint8Array | null = null;
    let period: number | null = null;
    for (const generation of generationsOf(
        board,
        step,
        seeded.lit,
        request.steps ?? DEFAULT_STEPS,
    )) {
        const { cells } = generation;
        let live = 0;
        let changed = 0;
        for (let cell = 0; cell < cells.length; cell += 1) {
            live += cells[cell] === 0 ? 0 : 1;
            changed += previous === null || previous[cell] === cells[cell] ? 0 : 1;
        }
        population.push(live);
        if (previous !== null) {
            changeRate.push(changed / Math.max(1, cells.length));
        }
        previous = cells;
        period = generation.period;
        if (period !== null) {
            break;
        }
    }
    const initial = population[0] ?? 0;
    const final = population[population.length - 1] ?? 0;
    const extinctionStep = population.indexOf(0);
    return {
        geometry: board.geometry,
        tiling_family: board.tiling_family,
        family: board.family,
        cell_count: board.cells.length,
        seed_bits: seedSize,
        seed_cells: seeded.lit.length,
        initial_population: initial,
        final_population: final,
        normalized_population: initial === 0 ? 0 : final / initial,
        classification: classify(final, period),
        period,
        steps_run: population.length - 1,
        extinction_step: extinctionStep === -1 ? null : extinctionStep,
        note: seeded.note,
        population,
        change_rate: changeRate,
        ...(request.include_states
            ? {
                  topology_spec: board.topology_spec,
                  initial_cells_by_id: Object.fromEntries(
                      seeded.lit.map(([cell, state]) => [cellId(board, cell), state]),
                  ),
                  final_cells_by_id: previous === null ? {} : sparseStates(board, previous),
              }
            : {}),
    };
}

/** Wrap one result per tiling in the response Python gives. */
export function summarizeAnalysis(
    request: CompareRequest,
    results: TopologyComparisonResultPayload[],
): SeedComparisonResult {
    const early = results.filter(
        ({ extinction_step }) =>
            extinction_step !== null && extinction_step < EARLY_EXTINCTION_STEPS,
    );
    return {
        rule_name: request.rule ?? "",
        seed: request.seed,
        seed_bits: seedBits(request.seed).length,
        traversal: request.traversal || "bfs",
        steps: request.steps ?? DEFAULT_STEPS,
        grid_size: request.grid_size ?? 0,
        degenerate: early.length > results.length / 2,
        results,
    };
}

/** Whether the export covers this tiling and, when given, this grid size. */
export function previewIsExported(index: WallIndex, request: TopologyPreviewRequest): boolean {
    return (
        index.geometries.includes(request.geometry) &&
        (request.grid_size === undefined || acceptsGridSize(index, request.grid_size))
    );
}

/** The board a preview asks for; null when only Python can build it. */
export function previewSize(
    tiling: WallTilingHeader,
    request: TopologyPreviewRequest,
): WallSize | null {
    const { grid_size, width, height, patch_depth } = request;
    if (grid_size !== undefined) {
        return sizeForGrid(tiling, grid_size);
    }
    if (width === undefined || height === undefined) {
        return null;
    }
    // The smallest grid sizes are below what a board of its own size may have.
    const onGrid = width === height && sizeForGrid(tiling, width).width === width;
    const { sizing_mode, patch_depth: exportedDepth } = tiling.topology_spec;
    // A patch tiling needs its depth named; a grid takes none or its usual one.
    const exported = onGrid
        ? patch_depth === exportedDepth ||
          (sizing_mode === "patch_depth"
              ? hasPatchDepth(tiling, patch_depth)
              : patch_depth === undefined)
        : fitsOwnSize(tiling, {
              width,
              height,
              ...(patch_depth === undefined ? {} : { patch_depth }),
          });
    return exported ? withDepth(tiling, { width, height }, patch_depth) : null;
}

/** Build a preview payload; null when its seed is unknown. */
export function previewFromBoard(
    board: WallBoard,
    request: TopologyPreviewRequest,
): TopologyPreview | null {
    const order = request.traversal === undefined ? [] : own(board.orders, request.traversal);
    const shape = request.pattern ? own(board.shapes, request.pattern) : [];
    if (!order || !shape) {
        return null;
    }
    const [, , x = 0, y = 0] = board.cells[board.orders.bfs?.[0] ?? 0] ?? [];
    return {
        topology_revision: board.topology_revision,
        topology_spec: board.topology_spec,
        center: { x, y },
        cells: board.cells.map(([id, kind, ...points]) => {
            const pairs: { x: number; y: number }[] = [];
            for (let index = 0; index + 1 < points.length; index += 2) {
                pairs.push({ x: points[index] ?? 0, y: points[index + 1] ?? 0 });
            }
            const [center = { x: 0, y: 0 }, ...vertices] = pairs;
            return { id, kind: board.kinds[kind] ?? "", center, vertices };
        }),
        neighbors: board.neighbors.map((row) => [...row].sort((a, b) => a - b)),
        ...(request.traversal === undefined
            ? {}
            : { order: order.map((index) => cellId(board, index)) }),
        ...(request.pattern
            ? { shape_cells: Object.fromEntries(shape.map((index) => [cellId(board, index), 1])) }
            : {}),
    };
}
