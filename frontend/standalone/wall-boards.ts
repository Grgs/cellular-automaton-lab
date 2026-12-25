/**
 * Builds the board of an exported tiling at any size.
 *
 * Python exports a patch tiling as its one board, and a repeating tiling as the
 * unit laid out here. This reproduces Python's board exactly: cell order, ids, adjacency, seed
 * orders and named-seed placement. Seed placement can hinge on the last bit of
 * a coordinate, so the arithmetic below keeps Python's order of operations. The
 * parity test runs this file directly in Node, so keep its imports type-only.
 */

import type { WallBoard, WallSize, WallTilingHeader } from "./wall-engine.js";

type Point = [number, number];
/** A neighbor's face and its column and row distance. */
type NeighborStep = [number, number, number];

interface LatticeFace {
    /** The cell id, with `{x}` and `{y}` to fill in. */
    id: string;
    kind: string;
    /** Null where the center is the mean of the placed vertices. */
    center: Point | null;
    vertices: Point[];
    /** Columns and rows this face fills beyond the board's size. */
    extra: Point;
    /** Steps to the neighbors, for even rows and then odd rows. */
    neighbors: [NeighborStep[], NeighborStep[]];
}

interface WallLattice extends WallTilingHeader {
    /** One per board size, from the smallest. */
    topology_revisions: string[];
    unit: Point;
    odd_row_shift: number;
    /** Set when every row shifts by this much more than the one above. */
    row_skew: number | null;
    /** Two faces alternate by (x + y) % 2 instead of both filling each unit. */
    checkerboard: boolean;
    faces: LatticeFace[];
    patterns: Record<string, Point[]>;
}

interface Place {
    face: LatticeFace;
    faceIndex: number;
    x: number;
    y: number;
}

const ANGLE_EPSILON = 1e-9;
const ROW_BUCKET = 0.25;
const ANGLE_BUCKET = 1e-9;
/** Copies of one corner differ by under 1e-7, and different corners by over 0.01. */
const CORNER_TOLERANCE = 1e-4;
const CORNER_BUCKET = 1e-3;

/** Python's `sum` of floats, which carries a correction term. */
function sum(values: readonly number[]): number {
    let total = 0;
    let correction = 0;
    for (const value of values) {
        const next = total + value;
        correction +=
            Math.abs(total) >= Math.abs(value) ? total - next + value : value - next + total;
        total = next;
    }
    return total + correction;
}

/** Python's `round`, which sends halves to the even neighbor. */
function round(value: number): number {
    const floor = Math.floor(value);
    const fraction = value - floor;
    if (fraction === 0.5) {
        return floor % 2 === 0 ? floor : floor + 1;
    }
    return fraction < 0.5 ? floor : floor + 1;
}

function compare(left: string | number, right: string | number): number {
    if (left === right) {
        return 0;
    }
    return left < right ? -1 : 1;
}

function clockwiseKey(angle: number): number {
    const key = (Math.PI / 2 - angle) % (2 * Math.PI);
    return key < 0 ? key + 2 * Math.PI : key;
}

function distance([ax, ay]: Point, [bx, by]: Point): number {
    return Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
}

function placesFor(lattice: WallLattice, { width, height }: WallSize): Place[] {
    const places: Place[] = [];
    const fill = (faceIndex: number, x: number, y: number): void => {
        const face = lattice.faces[faceIndex];
        if (face) {
            places.push({ face, faceIndex, x, y });
        }
    };
    if (lattice.checkerboard) {
        for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
                fill((x + y) % 2, x, y);
            }
        }
        return places;
    }
    lattice.faces.forEach(({ extra: [columns, rows] }, faceIndex) => {
        for (let y = 0; y < height + rows; y += 1) {
            for (let x = 0; x < width + columns; x += 1) {
                fill(faceIndex, x, y);
            }
        }
    });
    return places;
}

function outlineOf(lattice: WallLattice, { face, x, y }: Place): [Point, Point[]] {
    const oddRowShift = y % 2 === 1 ? lattice.odd_row_shift : 0;
    const shift = lattice.row_skew === null ? oddRowShift : lattice.row_skew * y;
    const dx = x * lattice.unit[0] + shift;
    const dy = y * lattice.unit[1];
    const vertices = face.vertices.map(([vx, vy]): Point => [vx + dx, vy + dy]);
    const center: Point = face.center
        ? [face.center[0] + dx, face.center[1] + dy]
        : [
              sum(vertices.map((vertex) => vertex[0])) / vertices.length,
              sum(vertices.map((vertex) => vertex[1])) / vertices.length,
          ];
    return [center, vertices];
}

function neighborsOf(places: readonly Place[]): number[][] {
    const key = (faceIndex: number, x: number, y: number): string => `${faceIndex}:${x}:${y}`;
    const indexes = new Map(
        places.map(({ faceIndex, x, y }, index) => [key(faceIndex, x, y), index]),
    );
    return places.map(({ face, x, y }) =>
        face.neighbors[y % 2 === 0 ? 0 : 1].flatMap(
            ([faceIndex, dx, dy]) => indexes.get(key(faceIndex, x + dx, y + dy)) ?? [],
        ),
    );
}

/** Graph distance from the cells nearest the middle of the board. */
function ringsFrom(middle: Point, centers: readonly Point[], neighbors: number[][]): number[] {
    const distances = centers.map((center) => distance(center, middle));
    const nearest = Math.min(...distances);
    const rings: number[] = distances.map((value) =>
        Math.abs(value - nearest) <= ANGLE_EPSILON ? 0 : -1,
    );
    const queue = [...rings.keys()].filter((index) => rings[index] === 0);
    for (const index of queue) {
        for (const neighbor of neighbors[index] ?? []) {
            if (rings[neighbor] === -1) {
                rings[neighbor] = (rings[index] ?? 0) + 1;
                queue.push(neighbor);
            }
        }
    }
    return rings.map((ring) => Math.max(ring, 0));
}

function sortedIndexes(ids: readonly string[], keys: readonly Point[]): number[] {
    return [...ids.keys()].sort((left, right) => {
        const [leftFirst, leftSecond] = keys[left] ?? [0, 0];
        const [rightFirst, rightSecond] = keys[right] ?? [0, 0];
        return (
            compare(leftFirst, rightFirst) ||
            compare(leftSecond, rightSecond) ||
            compare(ids[left] ?? "", ids[right] ?? "")
        );
    });
}

/** Median distance from a cell to its nearest neighbor. */
function pitchOf(centers: readonly Point[], neighbors: number[][]): number {
    const nearest = centers
        .map((center, index) =>
            Math.min(
                ...(neighbors[index] ?? [])
                    .map((neighbor) => distance(centers[neighbor] ?? center, center))
                    .filter((value) => value > 0),
            ),
        )
        .filter(Number.isFinite)
        .sort(compare);
    return nearest[Math.floor(nearest.length / 2)] ?? 1;
}

function placePattern(
    offsets: readonly Point[],
    [middleX, middleY]: Point,
    pitch: number,
    centers: readonly Point[],
): number[] {
    const meanX = sum(offsets.map(([x]) => x)) / offsets.length;
    const meanY = sum(offsets.map(([, y]) => y)) / offsets.length;
    const lit = offsets.map(([x, y]) => {
        const targetX = middleX + (x - meanX) * pitch;
        const targetY = middleY + (y - meanY) * pitch;
        let best = 0;
        let bestDistance = Infinity;
        centers.forEach(([cx, cy], index) => {
            const squared = (cx - targetX) ** 2 + (cy - targetY) ** 2;
            if (squared < bestDistance) {
                best = index;
                bestDistance = squared;
            }
        });
        return best;
    });
    return [...new Set(lit)];
}

/** Lay out a board of `width` by `height` units. */
function layOutBoard(lattice: WallLattice, size: WallSize): WallBoard {
    const { width, height } = size;
    const places = placesFor(lattice, size);
    const outlines = places.map((place) => outlineOf(lattice, place));
    const centers = outlines.map(([center]) => center);
    const ids = places.map(({ face, x, y }) =>
        face.id.replace("{x}", String(x)).replace("{y}", String(y)),
    );
    const neighbors = neighborsOf(places);
    const middle: Point = [
        sum(centers.map(([x]) => x)) / centers.length,
        sum(centers.map(([, y]) => y)) / centers.length,
    ];
    const rings = ringsFrom(middle, centers, neighbors);
    const pitch = pitchOf(centers, neighbors);
    const kinds = [...new Set(lattice.faces.map((face) => face.kind))].sort();
    const { geometry, tiling_family, family, label, version, topology_spec, dimensions } = lattice;
    return {
        version,
        geometry,
        tiling_family,
        family,
        label,
        dimensions,
        topology_spec: { ...topology_spec, width, height },
        // Only square boards within the grid sizes have Python's revision.
        topology_revision:
            (width === height ? lattice.topology_revisions[width - dimensions[0]] : undefined) ??
            `${geometry}:${width}:${height}`,
        kinds,
        cells: places.map(({ face }, index) => {
            const [center, vertices] = outlines[index] ?? [[0, 0], []];
            return [ids[index] ?? "", kinds.indexOf(face.kind), ...center, ...vertices.flat()];
        }),
        neighbors,
        orders: {
            bfs: sortedIndexes(
                ids,
                centers.map(([x, y], index) => [
                    rings[index] ?? 0,
                    round(clockwiseKey(Math.atan2(-(y - middle[1]), x - middle[0])) / ANGLE_BUCKET),
                ]),
            ),
            "row-major": sortedIndexes(
                ids,
                centers.map(([x, y]) => [round(y / ROW_BUCKET), round(x / ROW_BUCKET)]),
            ),
        },
        shapes: Object.fromEntries(
            Object.entries(lattice.patterns).map(([name, offsets]) => [
                name,
                placePattern(offsets, middle, pitch, centers),
            ]),
        ),
        repeats: {
            places: places.map(({ faceIndex, x, y }) => [faceIndex, x, y]),
            unit: lattice.unit,
            tiles: lattice.checkerboard ? 1 : lattice.faces.length,
            shifted: lattice.odd_row_shift !== 0,
            skew: lattice.row_skew ?? 0,
            checkerboard: lattice.checkerboard,
        },
    };
}

/** The board of `width` by `height` units; a patch tiling only records the size. */
export function boardAt(tiling: WallTilingHeader, size: WallSize): WallBoard {
    if ("faces" in tiling) {
        return layOutBoard(tiling as WallLattice, size);
    }
    const board = tiling as WallBoard;
    return {
        ...board,
        topology_spec: { ...board.topology_spec, ...size },
    };
}

/** Whether a point lies along one of an outline's sides. */
function liesOnSide([x, y]: Point, outline: readonly Point[]): boolean {
    return outline.some(([ax, ay], index) => {
        const [bx, by] = outline[(index + 1) % outline.length] ?? [ax, ay];
        const length = Math.hypot(bx - ax, by - ay);
        const along = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length;
        const away = Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / length;
        return away <= CORNER_TOLERANCE && along >= 0 && along <= length;
    });
}

/** Each corner of a board, with the cells that have it as one of theirs. */
function cornersOf(outlines: readonly Point[][]): { point: Point; cells: number[] }[] {
    const corners: { point: Point; cells: number[] }[] = [];
    const buckets = new Map<string, { point: Point; cells: number[] }>();
    const key = (x: number, y: number): string =>
        `${Math.floor(x / CORNER_BUCKET)}:${Math.floor(y / CORNER_BUCKET)}`;
    outlines.forEach((outline, cell) => {
        for (const [x, y] of outline) {
            const known = buckets.get(key(x, y));
            if (known) {
                known.cells.push(cell);
                continue;
            }
            const corner = { point: [x, y] as Point, cells: [cell] };
            corners.push(corner);
            // In every bucket that another copy of it could fall into.
            for (const dx of [-CORNER_TOLERANCE, CORNER_TOLERANCE]) {
                for (const dy of [-CORNER_TOLERANCE, CORNER_TOLERANCE]) {
                    buckets.set(key(x + dx, y + dy), corner);
                }
            }
        }
    });
    return corners;
}

/**
 * Every cell's neighbors when touching at a corner counts too. Python exports
 * the ones that share an edge; the rest follow from the outlines.
 */
export function touchingNeighbors({
    cells,
    neighbors,
}: Pick<WallBoard, "cells" | "neighbors">): number[][] {
    const outlines = cells.map(([, , , , ...points]) => {
        const outline: Point[] = [];
        for (let index = 0; index + 1 < points.length; index += 2) {
            outline.push([points[index] ?? 0, points[index + 1] ?? 0]);
        }
        return outline;
    });
    const touching = neighbors.map((row) => new Set(row));
    for (const { point, cells: owners } of cornersOf(outlines)) {
        const around = new Set(owners);
        for (const owner of owners) {
            for (const neighbor of neighbors[owner] ?? []) {
                // Where tiles are not edge to edge, a corner can lie on another tile's side.
                if (!around.has(neighbor) && liesOnSide(point, outlines[neighbor] ?? [])) {
                    around.add(neighbor);
                }
            }
        }
        for (const cell of around) {
            for (const other of around) {
                if (other !== cell) {
                    touching[cell]?.add(other);
                }
            }
        }
    }
    return touching.map((row) => [...row].sort((left, right) => left - right));
}
