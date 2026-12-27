import type { PeriodicFaceTilingDescriptor } from "./rendering.js";

export type SizingControl = "cell_size" | "patch_depth";

export interface TopologySpec {
    tiling_family: string;
    adjacency_mode: string;
    sizing_mode: string;
    width: number;
    height: number;
    patch_depth: number;
}

export interface SimulationDefaults {
    topology_spec: TopologySpec;
    speed: number;
    rule: string;
    min_grid_size: number;
    max_grid_size: number;
    min_patch_depth: number;
    max_patch_depth: number;
    min_speed: number;
    max_speed: number;
}

export interface UiDefaults {
    cell_size: number;
    min_cell_size: number;
    max_cell_size: number;
    storage_key: string;
}

export interface ThemeDefaults {
    default: string;
    storage_key: string;
}

export interface FrontendDefaults {
    simulation: SimulationDefaults;
    ui: UiDefaults;
    theme: ThemeDefaults;
}

export type BootstrappedFrontendDefaults = FrontendDefaults;

export interface ServerMetaPayload {
    app_name: string;
}

export type AperiodicImplementationStatus =
    "true_substitution" | "exact_affine" | "canonical_patch" | "known_deviation";

export interface BootstrappedAperiodicFamilyDefinition {
    tiling_family: string;
    label: string;
    experimental: boolean;
    implementation_status: AperiodicImplementationStatus;
    promotion_blocker: string | null;
    public_cell_kinds: readonly string[];
}

export interface AppBootstrapData {
    app_defaults: BootstrappedFrontendDefaults;
    topology_catalog: ReadonlyArray<BootstrappedTopologyDefinition>;
    periodic_face_tilings: ReadonlyArray<PeriodicFaceTilingDescriptor>;
    aperiodic_families: ReadonlyArray<BootstrappedAperiodicFamilyDefinition>;
    server_meta: ServerMetaPayload;
    snapshot_version: number;
}

export interface SizingPolicy {
    control: SizingControl;
    default: number;
    min: number;
    max: number;
    unsafe_max?: number;
}

export interface BootstrappedTopologyDefinition {
    tiling_family: string;
    label: string;
    picker_group: string;
    picker_order: number;
    mode_type: string;
    mode_label: string;
    mode_labels: Readonly<Record<string, string>>;
    sizing_mode: string;
    family: string;
    render_kind: string;
    viewport_sync_mode: string;
    supported_adjacency_modes: readonly string[];
    default_adjacency_mode: string;
    default_rules: Readonly<Record<string, string>>;
    geometry_keys: Readonly<Record<string, string>>;
    sizing_policy: Readonly<SizingPolicy>;
}

export type TopologyDefinition = BootstrappedTopologyDefinition;

export interface TopologyOption {
    value: string;
    label: string;
    group: string;
    order: number;
    family: string;
    previewKey: string;
    renderKind: string;
    sizingMode: string;
    searchWords: readonly string[];
}

export interface AdjacencyModeOption {
    value: string;
    label: string;
}

export interface PointPayload {
    x: number;
    y: number;
}

export interface ApiTopologyCellPayload {
    id: string;
    kind: string;
    neighbors: Array<string | null>;
    slot?: string;
    center?: PointPayload;
    vertices?: PointPayload[];
    tile_family?: string;
    orientation_token?: string;
    chirality_token?: string;
    decoration_tokens?: string[];
}

export type TopologyCell = ApiTopologyCellPayload;

export interface IndexedTopologyCell extends TopologyCell {
    index: number;
}

export interface TopologyIndex {
    byId: Map<string, IndexedTopologyCell>;
}

export interface ApiTopologyPayload {
    topology_revision: string;
    topology_spec: TopologySpec;
    cells: TopologyCell[];
}

export interface TopologyPayload extends ApiTopologyPayload {
    geometry?: string;
    width?: number;
    height?: number;
}

export interface CellStateDefinition {
    value: number;
    label: string;
    color: string;
    paintable: boolean;
}

export interface ApiRuleDefinition {
    name: string;
    display_name: string;
    description: string;
    default_paint_state: number;
    supports_randomize: boolean;
    states: CellStateDefinition[];
    rule_protocol: string;
    supports_all_topologies: boolean;
    compatible_tiling_families: string[] | null;
}

export interface RuleDefinition extends ApiRuleDefinition {
    label?: string;
}

/** How many cells a tiling's board has at any size. */
export type CellCountRule =
    | {
          /** Smallest and largest side; grid sizes beyond them are clamped. */
          dimensions: [number, number];
          /** The factors of width x height, width, height and 1. */
          factors: [number, number, number, number];
      }
    | {
          /** The patch depth a comparison uses, and the cells at each exported depth. */
          usual: number;
          depths: Record<string, number>;
      };

export interface RulesResponse {
    rules: RuleDefinition[];
}

/** A board of its own size, as an opened pattern's is. */
export interface BoardSize {
    width: number;
    height: number;
    patch_depth?: number;
}

export interface FilmstripRequest {
    seed: string;
    rule?: string;
    traversal?: string;
    /** Number of generations (including the seed frame) to capture. */
    frames?: number;
    grid_size?: number;
    /** The explicit tilings to run side by side (required for a filmstrip). */
    geometries: readonly string[];
    /** When set, seed each tiling with this named shape instead of the bit seed. */
    pattern?: string;
    /** Tilings whose board has its own size instead of the one `grid_size` gives. */
    board_sizes?: Readonly<Record<string, BoardSize>>;
    /** Count tiles that touch at a corner as neighbors too, on every tiling. */
    corner_neighbors?: boolean;
}

export interface TopologyFilmstrip {
    geometry: string;
    tiling_family: string;
    family: string;
    /**
     * Friendly catalog label (e.g. "Penrose P3 Rhombs"), shown on the board.
     * Absent from payloads produced before this field shipped, so render with
     * a `label || geometry` fallback.
     */
    label?: string;
    cell_count: number;
    /** Geometry descriptor used to fetch the shared topology preview on demand. */
    topology_spec: TopologySpec;
    /** One sparse live-cell map per generation; frames[0] is the seed. */
    frames: Record<string, number>[];
    extinction_step: number | null;
    period: number | null;
    note: string | null;
    /**
     * The traversal's cell ordering for this board: bit i of a bit-string seed
     * lands on seed_order[i], so a frame-0 cell edit pulls back to the shared
     * seed without re-deriving the traversal. Empty on build errors (and absent
     * from payloads produced before this field shipped).
     */
    seed_order?: string[];
}

export interface SeedFilmstripResult {
    rule_name: string;
    seed: string;
    traversal: string;
    /** All tilings share this frame count so one client clock keeps them in sync. */
    frame_count: number;
    grid_size: number;
    /** Present when the run counted corner neighbors too. */
    corner_neighbors?: true;
    tilings: TopologyFilmstrip[];
}

export interface TopologyPreviewRequest {
    geometry: string;
    width?: number;
    height?: number;
    patch_depth?: number;
    /** When set, the tiling is built at the size a comparison sweep would use. */
    grid_size?: number;
    traversal?: string;
    /** When set, the named shape's geometric placement is returned as shape_cells. */
    pattern?: string;
    /** Count tiles that touch at a corner as neighbors too. */
    corner_neighbors?: boolean;
}

export interface TopologyPreviewCell {
    id: string;
    kind: string;
    center: PointPayload;
    vertices: PointPayload[];
}

/** How the cells of a repeating tiling's board come from its unit. */
export interface TilingRepeats {
    /** Per cell: its tile in the unit, then the unit's column and row. */
    places: [tile: number, column: number, row: number][];
    /** The unit's width and height, and how many tiles it has. */
    unit: [number, number];
    tiles: number;
    /** Every other row of units is shifted sideways. */
    shifted: boolean;
    /** How much further sideways each row of units is than the one before. */
    skew: number;
    /** Two tiles take turns, one per unit, as on the triangle grid. */
    checkerboard: boolean;
}

/**
 * The sets of evenly spaced parallel lines that a never-repeating tiling comes from.
 * Each point where two lines cross is one of its tiles.
 */
export interface TilingGrids {
    /** Each set is turned from the one before by a full turn divided by this, back if negative. */
    symmetry: number;
    /** Per set, how far its first line is from the origin. */
    offsets: number[];
    /** The tiles, from the narrowest: how their ids start, and their kinds. */
    tiles: [prefix: string, kind: string][];
    /** Set when ids count lines, as in `rt:0:01:p1_n2_0_0_p3`; others say where the tile is. */
    ids_count_lines?: true;
    /** Set when tiles that touch at a corner are neighbors on this tiling, whatever is asked. */
    corners?: true;
}

/** A place as whole steps in four directions, 30 degrees apart, each half a tile's side long. */
export type Place = readonly [number, number, number, number];

/** A tile of a never-repeating tiling, and the test of a place that says whether it is there. */
export interface TileWindow {
    /** How its ids start, before the place of its center. */
    prefix: string;
    kind: string;
    /** One place that passes the first part of the test, which others pass by their distance to it. */
    place: Place;
    /** Its corners, seen from its center. */
    outline: Place[];
    /**
     * How far the place's image may lie each way: the direction in twelfths of a turn,
     * and p and q, where twice the distance is p + q times the root of 3.
     */
    limits: [direction: number, p: number, q: number][];
}

/** An x and a y, or how many steps to take along each of the `directions`. */
type SplitPlace = number[];

/** What a tile looks like and is called, seen from its own corner. */
export interface SplitShape {
    /** How its ids start, before the points that name it. */
    prefix: string;
    kind: string;
    /** Its corners, in order. It may bend inward, but its center of mass is inside it. */
    outline: SplitPlace[];
    /**
     * The points in its ids; missing when those hold the steps to its own corner, and only
     * that corner itself where pieces are turned.
     */
    named?: SplitPlace[];
    /** Set when ids have those as decimals, as in `abs:-2.414214:0.0:-1.0:0.0`. */
    decimals?: true;
}

/**
 * How the large tiles of a never-repeating tiling split into smaller ones. Each tile is
 * listed once for every way it can be turned, and split after growing. Where there is no
 * end to those ways, each place is an x and a y, followed by the cosine and the sine of how
 * the tile is turned.
 */
export interface TilingSplits {
    /** How many times larger tiles are before they split, or the steps that each step grows to. */
    growth: number | SplitPlace[];
    /** One step along each direction; missing when places are an x and a y. */
    directions?: [x: number, y: number][];
    tiles: {
        /** The tiles it splits into, as places in this list, and where they lie in it. */
        pieces: [tile: number, ...place: SplitPlace][];
        /** Missing for the other half of a tile, which its first half stands for. */
        shape?: SplitShape;
    }[];
    /** The tiles around the middle, which are there again each time that they split. */
    start: [tile: number, ...place: SplitPlace][];
    /** How far they have to be moved for that after growing; missing when they need not be. */
    shift?: SplitPlace;
}

export interface TopologyPreview {
    topology_revision: string;
    topology_spec: TopologySpec;
    cells: TopologyPreviewCell[];
    /** Where a comparison's seed lands, so a view can look at the action. */
    center: PointPayload;
    /** Set for a hyperbolic tiling, whose tiles shrink toward a rim: views show all of it. */
    disk?: true;
    /** Per cell, the sorted indexes of its neighbors in `cells`. */
    neighbors: number[][];
    /** Set for a tiling that repeats. */
    repeats?: TilingRepeats;
    /** Set for a tiling that never repeats, but whose tiles are known at any place. */
    grids?: TilingGrids;
    /** The same, for a tiling whose tiles are where a test of their place says so. */
    windows?: TileWindow[];
    /** The same, for a tiling whose large tiles split into smaller ones. */
    splits?: TilingSplits;
    /** Set when tiles that touch at a corner count as neighbors too. */
    corner_neighbors?: true;
    /** Cell ids in canonical traversal order; present only when a traversal was requested. */
    order?: string[];
    /** Live cell ids for a named shape's placement; present only when a pattern was requested. */
    shape_cells?: Record<string, number>;
}

export interface CellIdentifier {
    id: string;
}

export interface CellStateUpdate extends CellIdentifier {
    state: number;
}

export interface CartesianSeedCell {
    x: number;
    y: number;
    state: number;
}

export interface PatternPayload {
    format: string;
    version: number;
    topology_spec: TopologySpec;
    rule: string;
    cells_by_id: Record<string, number>;
    /** Present when the board counts corner neighbors too. */
    corner_neighbors?: true;
    /** Present when the cells are a kaleidoscope drawing, which runs without a rim. */
    kaleidoscope?: true;
    /** Present when the cells are on the endless tiling, where some may lie off the board. */
    endless?: true;
}

export interface ParsedPattern {
    format: string;
    version: number;
    topologySpec: TopologySpec;
    rule: string;
    cellsById: Record<string, number>;
    cornerNeighbors?: true;
    kaleidoscope?: true;
    endless?: true;
    patchDepth: number;
    width: number;
    height: number;
}

export interface PresetMetadata {
    id: string;
    label: string;
    description: string | null;
}

export interface PresetBuildContext {
    width: number;
    height: number;
    geometry: string;
    presetId: string;
}

export interface SimulationStateUpdate {
    topology_spec: TopologySpec;
    speed: number;
    running: boolean;
    generation: number;
    state_revision: number;
    state_epoch: number;
    rule: RuleDefinition;
    topology_revision: string;
    cell_states: number[];
}

export interface ApiSimulationSnapshot extends SimulationStateUpdate {
    topology: TopologyPayload;
}

export type SimulationSnapshot = ApiSimulationSnapshot;
