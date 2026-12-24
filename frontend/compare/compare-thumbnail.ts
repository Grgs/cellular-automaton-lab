import type { PointPayload, TopologyPreview, TopologyPreviewCell } from "../types/domain.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const polygonIndexes = new WeakMap<SVGSVGElement, Map<string, SVGPolygonElement>>();
const renderedStates = new WeakMap<SVGSVGElement, Readonly<Record<string, number>>>();

/** Empty cells are tinted by shape, from the largest kind of cell to the smallest. */
const KIND_FILLS = [
    "var(--tone-cream, #f8f1e5)",
    "var(--tone-linen, #ead6b6)",
    "var(--tone-sand, #efe4d0)",
];
/** Line width in geometry units, for a thumbnail that shows the whole board. */
const LINE_WIDTH = "0.02";

export interface ThumbnailBounds {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

export interface ThumbnailOptions {
    /** Max rendered dimension in px; the other axis scales to preserve aspect ratio. */
    size?: number;
    /** Fill for a live cell given its (non-zero) state. */
    liveColor?: (state: number) => string;
    label?: string;
}

const DEFAULTS = {
    size: 132,
    liveColor: () => "var(--live, #1f2430)",
};

/** Bounding box over every cell vertex (geometry units). */
export function computeBounds(cells: readonly TopologyPreviewCell[]): ThumbnailBounds {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const cell of cells) {
        for (const vertex of cell.vertices) {
            minX = Math.min(minX, vertex.x);
            minY = Math.min(minY, vertex.y);
            maxX = Math.max(maxX, vertex.x);
            maxY = Math.max(maxY, vertex.y);
        }
    }
    if (!Number.isFinite(minX)) {
        return { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    }
    return { minX, minY, maxX, maxY };
}

/** Rendered px dimensions for a bounds box, capped at `size` on the longer axis. */
export function fitDimensions(
    bounds: ThumbnailBounds,
    size: number,
): { width: number; height: number } {
    const w = Math.max(bounds.maxX - bounds.minX, 1e-6);
    const h = Math.max(bounds.maxY - bounds.minY, 1e-6);
    if (w >= h) {
        return { width: size, height: Math.max(1, Math.round((size * h) / w)) };
    }
    return { width: Math.max(1, Math.round((size * w) / h)), height: size };
}

export function polygonArea(vertices: readonly PointPayload[]): number {
    let twice = 0;
    vertices.forEach(({ x, y }, index) => {
        const next = vertices[(index + 1) % vertices.length];
        twice += next ? x * next.y - next.x * y : 0;
    });
    return Math.abs(twice) / 2;
}

/** The fill for each kind's empty cells. Equal-sized kinds go by how common they are. */
export function kindFills(cells: readonly TopologyPreviewCell[]): Map<string, string> {
    const kinds = new Map<string, { area: number; count: number }>();
    for (const { kind, vertices } of cells) {
        const known = kinds.get(kind);
        if (known) {
            known.count += 1;
        } else {
            kinds.set(kind, { area: polygonArea(vertices), count: 1 });
        }
    }
    const ranked = [...kinds].sort(([, left], [, right]) =>
        Math.abs(left.area - right.area) > 0.01 * left.area
            ? right.area - left.area
            : right.count - left.count,
    );
    return new Map(ranked.map(([kind], rank) => [kind, KIND_FILLS[rank % KIND_FILLS.length]!]));
}

function svgElement<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attributes: Record<string, string>,
): SVGElementTagNameMap[K] {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, value);
    }
    return element;
}

/**
 * Render a tiling's board (one polygon per cell) as an SVG, colouring live
 * cells from `cellsById`. The board geometry already matches the app's screen
 * orientation (y increases downward), so vertices map straight onto the viewBox.
 */
export function buildBoardThumbnailSvg(
    preview: TopologyPreview,
    cellsById: Record<string, number>,
    options: ThumbnailOptions = {},
): SVGSVGElement {
    const size = options.size ?? DEFAULTS.size;
    const liveColor = options.liveColor ?? DEFAULTS.liveColor;

    const bounds = computeBounds(preview.cells);
    const { width, height } = fitDimensions(bounds, size);
    const svg = svgElement("svg", {
        viewBox: `${bounds.minX} ${bounds.minY} ${Math.max(bounds.maxX - bounds.minX, 1e-6)} ${Math.max(bounds.maxY - bounds.minY, 1e-6)}`,
        width: String(width),
        height: String(height),
        class: "compare-thumb",
        // The cells inherit the line, so a resize restyles one element.
        "stroke-width": LINE_WIDTH,
        role: "img",
        "aria-label": options.label ?? "Board preview",
    });
    const polygonIndex = new Map<string, SVGPolygonElement>();
    const fills = kindFills(preview.cells);

    for (const cell of preview.cells) {
        if (cell.vertices.length < 3) {
            continue;
        }
        const state = cellsById[cell.id] ?? 0;
        const emptyFill = fills.get(cell.kind) ?? KIND_FILLS[0]!;
        const polygon = svgElement("polygon", {
            points: cell.vertices.map((vertex) => `${vertex.x},${vertex.y}`).join(" "),
            fill: state !== 0 ? liveColor(state) : emptyFill,
            // Hit-testing hook: the wall's edit mode resolves pointer events to
            // a cell through this attribute.
            "data-cell-id": cell.id,
        });
        if (state !== 0) {
            polygon.classList.add("is-live");
        }
        polygonIndex.set(cell.id, polygon);
        svg.append(polygon);
    }
    polygonIndexes.set(svg, polygonIndex);
    renderedStates.set(svg, { ...cellsById });
    return svg;
}

/** Point out one cell and its neighbors; null clears the marks. */
export function markBoardCells(
    svg: SVGSVGElement,
    cellId: string | null,
    neighborIds: readonly string[],
): void {
    for (const polygon of svg.querySelectorAll(".is-inspected, .is-neighbor")) {
        polygon.classList.remove("is-inspected", "is-neighbor");
    }
    const polygonIndex = polygonIndexes.get(svg);
    const mark = (id: string, name: string): void => {
        const polygon = polygonIndex?.get(id);
        if (polygon) {
            polygon.classList.add(name);
            // Drawn last, so its outline is not covered by the cells around it.
            svg.append(polygon);
        }
    };
    if (cellId !== null) {
        neighborIds.forEach((id) => mark(id, "is-neighbor"));
        mark(cellId, "is-inspected");
    }
}

/**
 * Note the cells' states on a board whose colors are drawn elsewhere. `data-state`
 * and the class say what each cell is; no style reads them, so this costs the
 * browser no styling or drawing.
 */
export function recordBoardStates(
    svg: SVGSVGElement,
    cellsById: Readonly<Record<string, number>>,
    label: string,
): void {
    const polygonIndex = polygonIndexes.get(svg);
    const previous = renderedStates.get(svg) ?? {};
    const record = (cellId: string, state: number): void => {
        const polygon = polygonIndex?.get(cellId);
        if (polygon && (previous[cellId] ?? 0) !== state) {
            polygon.setAttribute("data-state", String(state));
            polygon.classList.toggle("is-live", state !== 0);
        }
    };
    for (const cellId in previous) {
        if (!cellsById[cellId]) {
            record(cellId, 0);
        }
    }
    for (const cellId in cellsById) {
        record(cellId, cellsById[cellId] ?? 0);
    }
    svg.setAttribute("aria-label", label);
    renderedStates.set(svg, cellsById);
}
