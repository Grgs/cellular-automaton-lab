import type { TopologyCell } from "./domain.js";
import type { PaintableCell } from "./editor.js";

export interface Point2D {
    x: number;
    y: number;
}

export interface RenderableTopologyCell extends TopologyCell {
    kind?: string;
    x?: number;
    y?: number;
    center?: Point2D | null;
    vertices?: Point2D[];
}

export interface GridMetrics {
    geometry: string;
    width: number;
    height: number;
    cellSize: number;
    gap: number;
    cssWidth: number;
    cssHeight: number;
    xInset: number;
    yInset: number;
    pitch?: number;
    horizontalPitch?: number;
    verticalPitch?: number;
    radius?: number;
    hexWidth?: number;
    hexHeight?: number;
    oddRowOffset?: number;
    triangleSide?: number;
    triangleHeight?: number;
    scale?: number;
    coordinateScale?: number;
    baseMinX?: number;
    baseMinY?: number;
    unitWidth?: number;
    unitHeight?: number;
    rowOffsetX?: number;
}

export interface CanvasColors {
    line: string;
    dead: string;
    deadAlt: string;
    lineSoft: string;
    lineStrong: string;
    lineAperiodic: string;
    live: string;
    accent: string;
    accentStrong: string;
    toneCream: string;
    toneLinen: string;
    toneSand: string;
    toneFlax: string;
    toneTan: string;
    toneStone: string;
    toneRose: string;
    toneClay: string;
    toneShadow: string;
}

export interface RenderStyle {
    mode: "compact" | "standard" | "detailed";
    geometry: string;
    lineColorToken: string;
    triangleStrokeEnabled: boolean;
}

export interface CanvasRenderStyle extends RenderStyle {
    lineColor: string;
    aperiodicLineColor: string;
    hoverTintColor: string;
    hoverStrokeColor: string;
    selectionTintColor: string;
    selectionStrokeColor: string;
    gesturePaintStrokeColor: string;
    gestureEraseStrokeColor: string;
}

export interface HexGeometryCell {
    centerX: number;
    centerY: number;
    radius: number;
    hexWidth: number;
    minX?: number;
    maxX?: number;
    minY?: number;
    maxY?: number;
}

export interface TriangleGeometryCell {
    vertices: Point2D[];
    centerX?: number;
    centerY?: number;
    minX?: number;
    maxX?: number;
    minY?: number;
    maxY?: number;
}

export interface PolygonGeometryCell {
    cell: RenderableTopologyCell;
    vertices: Point2D[];
    centerX: number;
    centerY: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}

export interface PolygonSpatialIndex {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    columnCount: number;
    rowCount: number;
    bucketWidth: number;
    bucketHeight: number;
    buckets: PolygonGeometryCell[][];
    sourceIndexes: Map<PolygonGeometryCell, number>;
}

export interface PolygonIntersectionBounds {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}

export interface PeriodicFaceTilingDescriptor {
    geometry: string;
    label: string;
    metric_model: string;
    base_edge: number;
    unit_width: number;
    unit_height: number;
    min_dimension: number;
    min_x: number;
    min_y: number;
    max_x: number;
    max_y: number;
    cell_count_per_unit: number;
    row_offset_x: number;
    lattice_skew_x?: number;
}

export interface HexGeometryCache {
    type: "hex";
    cells: HexGeometryCell[][];
}

export interface TriangleGeometryCache {
    type: "triangle";
    cells: TriangleGeometryCell[][];
    strokePath: Path2D | null;
}

export interface PolygonGeometryCache {
    type: string;
    cells: PolygonGeometryCell[];
    cellsById: Map<string, PolygonGeometryCell>;
    strokePath: Path2D | null;
    spatialIndex?: PolygonSpatialIndex | null;
}

export type GeometryCache = HexGeometryCache | TriangleGeometryCache | PolygonGeometryCache;

export interface RenderedCellArgs {
    context: CanvasRenderingContext2D;
    cell: TopologyCell | PaintableCell;
    stateValue: number;
    metrics: GridMetrics;
    cache: GeometryCache | null;
    colors: CanvasColors;
    colorLookup: Map<number, string>;
    renderStyle?: CanvasRenderStyle;
    renderLayer?:
        "committed" | "hover" | "selected" | "preview" | "gesture-paint" | "gesture-erase";
    resolveRenderedCellColor: (
        stateValue: number,
        colorLookup: Map<number, string>,
        fallbackColors: CanvasColors,
        options?: {
            geometry?: string;
            x?: number | null;
            y?: number | null;
            cell?: TopologyCell | PaintableCell | null;
            tileColorsEnabled?: boolean;
        },
    ) => string;
}
