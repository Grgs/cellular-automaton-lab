/**
 * Runs comparison-wall boards in the browser from data Python exported.
 *
 * Python builds and verifies every tiling; this module only steps rules over
 * the exported adjacency and must match the Python engine exactly. The parity
 * test runs this file directly in Node, so keep its imports type-only.
 */

import type {
    FilmstripRequest,
    RuleDefinition,
    SeedFilmstripResult,
    TopologyFilmstrip,
    TopologyPreview,
    TopologyPreviewRequest,
    TopologySpec,
} from "../types/domain.js";

const WALL_DATA_VERSION = 2;
// Bounds and defaults mirror backend/simulation/seeding; requests outside them go to Python.
const DEFAULT_FRAMES = 60;
const MAX_FRAMES = 240;
const MAX_TILINGS = 6;
const MAX_SEED_LENGTH = 4096;

export interface WallIndex {
    version: number;
    /** Smallest and largest grid size a comparison accepts. */
    grid_sizes: [number, number];
    geometries: string[];
    rules: RuleDefinition[];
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

type Stepper = (cells: Uint8Array, neighbors: readonly number[][]) => Uint8Array;

/** Total lookup for indexes the exporter guarantees to be in range. */
function at(cells: Uint8Array, index: number): number {
    return cells[index] ?? 0;
}

function lifeLike(births: readonly number[], survives: readonly number[]): Stepper {
    return (cells, neighbors) =>
        cells.map((state, index) => {
            let live = 0;
            for (const neighbor of neighbors[index] ?? []) {
                live += at(cells, neighbor) === 0 ? 0 : 1;
            }
            return (state === 1 ? survives : births).includes(live) ? 1 : 0;
        });
}

const greenbergHastings: Stepper = (cells, neighbors) =>
    cells.map((state, index) => {
        if (state === 1 || state === 2) {
            return state + 1;
        }
        if (state !== 0) {
            return 0;
        }
        return (neighbors[index] ?? []).some((neighbor) => at(cells, neighbor) === 1) ? 1 : 0;
    });

const wireworld: Stepper = (cells, neighbors) =>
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

/** The rules that need nothing but adjacency. Every other rule runs in Python. */
const STEPPERS: Readonly<Record<string, Stepper>> = {
    conway: lifeLike([3], [2, 3]),
    hexlife: lifeLike([2], [3, 4]),
    highlife: lifeLike([3, 6], [2, 3]),
    "life-b2-s23": lifeLike([2], [2, 3]),
    "penrose-greenberg-hastings": greenbergHastings,
    trilife: lifeLike([4], [3, 4, 5]),
    wireworld,
};

function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
    return Object.hasOwn(record, key) ? record[key] : undefined;
}

export function isWallIndex(value: unknown): value is WallIndex {
    const index = value as Partial<WallIndex> | null;
    return (
        index?.version === WALL_DATA_VERSION &&
        Array.isArray(index.grid_sizes) &&
        Array.isArray(index.geometries) &&
        Array.isArray(index.rules)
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
export function dimensionFor(tiling: WallTilingHeader, gridSize: number): number {
    const [smallest, largest] = tiling.dimensions;
    return Math.min(Math.max(gridSize, smallest), largest);
}

/** The tilings a request needs, or null when only Python can answer it. */
export function filmstripGeometries(index: WallIndex, request: FilmstripRequest): string[] | null {
    const geometries = [...new Set(request.geometries)];
    const frames = request.frames ?? DEFAULT_FRAMES;
    const supported =
        (Boolean(request.pattern) || request.seed.trim() !== "") &&
        request.seed.length <= MAX_SEED_LENGTH &&
        own(STEPPERS, request.rule ?? "") !== undefined &&
        acceptsGridSize(index, request.grid_size) &&
        Number.isInteger(frames) &&
        frames >= 1 &&
        frames <= MAX_FRAMES &&
        geometries.length >= 1 &&
        request.geometries.length <= MAX_TILINGS &&
        geometries.every((geometry) => index.geometries.includes(geometry));
    return supported ? geometries : null;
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

function runBoard(
    board: WallBoard,
    step: Stepper,
    litCells: readonly number[],
    frameCount: number,
    order: readonly number[],
    note: string | null,
): TopologyFilmstrip {
    let cells = new Uint8Array(board.cells.length);
    for (const index of litCells) {
        cells[index] = 1;
    }
    const frames: Record<string, number>[] = [];
    const seen = new Map<string, number>();
    let period: number | null = null;
    let extinctionStep: number | null = null;
    for (let generation = 0; generation < frameCount; generation += 1) {
        if (generation > 0) {
            cells = new Uint8Array(step(cells, board.neighbors));
        }
        frames.push(sparseStates(board, cells));
        if (extinctionStep === null && generation > 0 && cells.every((state) => state === 0)) {
            extinctionStep = generation;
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
    boards: readonly WallBoard[],
    request: FilmstripRequest,
): SeedFilmstripResult | null {
    const rule = request.rule ?? "";
    const step = own(STEPPERS, rule);
    const traversal = request.traversal || "bfs";
    const frameCount = request.frames ?? DEFAULT_FRAMES;
    const bits = request.seed.replace(/[^01]/g, "");
    if (!step) {
        return null;
    }
    const tilings: TopologyFilmstrip[] = [];
    for (const board of boards) {
        const order = own(board.orders, traversal);
        const lit = request.pattern
            ? own(board.shapes, request.pattern)
            : order?.filter((_, position) => bits[position] === "1");
        if (!order || !lit) {
            return null;
        }
        const truncated = !request.pattern && bits.length > board.cells.length;
        tilings.push(
            runBoard(board, step, lit, frameCount, order, truncated ? "seed-truncated" : null),
        );
    }
    return {
        rule_name: rule,
        seed: request.seed,
        traversal,
        frame_count: frameCount,
        grid_size: request.grid_size ?? 0,
        tilings,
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
export function previewDimension(
    tiling: WallTilingHeader,
    request: TopologyPreviewRequest,
): number | null {
    const { grid_size, width, height, patch_depth } = request;
    if (grid_size !== undefined) {
        return dimensionFor(tiling, grid_size);
    }
    const exported =
        width !== undefined &&
        Number.isInteger(width) &&
        width === height &&
        patch_depth === tiling.topology_spec.patch_depth &&
        dimensionFor(tiling, width) === width;
    return exported ? width : null;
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
    return {
        topology_revision: board.topology_revision,
        topology_spec: board.topology_spec,
        cells: board.cells.map(([id, kind, ...points]) => {
            const pairs: { x: number; y: number }[] = [];
            for (let index = 0; index + 1 < points.length; index += 2) {
                pairs.push({ x: points[index] ?? 0, y: points[index + 1] ?? 0 });
            }
            const [center = { x: 0, y: 0 }, ...vertices] = pairs;
            return { id, kind: board.kinds[kind] ?? "", center, vertices };
        }),
        ...(request.traversal === undefined
            ? {}
            : { order: order.map((index) => cellId(board, index)) }),
        ...(request.pattern
            ? { shape_cells: Object.fromEntries(shape.map((index) => [cellId(board, index), 1])) }
            : {}),
    };
}
