/**
 * The tiles, at any place, of a tiling that comes from grids of parallel lines.
 *
 * Such a tiling never repeats, but nothing about a tile depends on the ones laid
 * before it. Each point where two lines cross is one rhombus: its sides point along
 * the two lines' normals, and how many lines of every other grid lie between it and
 * the origin says where it is. So a tile's number holds its two lines, and its
 * outline and its neighbors, the next crossings along them, follow from that.
 * `backend/simulation/aperiodic_penrose_multigrid.py` builds the board the same way,
 * and `backend/simulation/penrose.py` lays the same tiles along one line after another.
 *
 * `tests/unit/test_wall_engine_parity.py` runs this file directly in Node, so keep
 * its imports type-only.
 */

import type { PointPayload, TopologyPreview } from "../types/domain.js";
import type { TileSource } from "./wall-plane.js";

/** Lines in each grid, with the ones around the origin in the middle. */
const SPAN = 2 ** 20;
const MIDDLE = SPAN / 2;
/** How far out ids are read, in the lines of one grid; the rest is room to run into. */
const FARTHEST_NAMED = MIDDLE - 10_000;
const CELL_ID = /^(.*):([pn]\d+|0):([pn]\d+|0)$/;
/** The same, when ids count lines: a sector, the tile's two grids, and lines of every grid. */
const LINE_ID = /^.*:\d:(\d)(\d):([pn\d_]+)$/;
/** Ids hold coordinates as whole numbers of this many to the unit. */
const ID_SCALE = 1_000_000;
/** How far a center may be from the rounded one that names it. */
const SAME_PLACE = 1e-4;
/** Two tiles' centers are further apart than this. */
const BUCKET = 1e-2;

/** Two grids whose lines cross, and the rhombus they make. */
interface Pair {
    first: number;
    second: number;
    /** The sine of the angle from one normal to the other. */
    turn: number;
    prefix: string;
    kind: string;
}

function encode(whole: number): string {
    return whole === 0 ? "0" : `${whole < 0 ? "n" : "p"}${Math.abs(whole)}`;
}

function decode(text: string): number {
    return (text.startsWith("n") ? -1 : 1) * Number(text.replace(/\D/, ""));
}

/** Null for a tiling without line grids, or a board that is not a part of it. */
export function createGridTiles({
    cells,
    grids,
}: Pick<TopologyPreview, "cells" | "grids">): TileSource | null {
    if (!grids) {
        return null;
    }
    const { offsets, symmetry, tiles } = grids;
    const count = offsets.length;
    const normals = offsets.map((_, grid): PointPayload => {
        const angle = (2 * Math.PI * grid) / symmetry;
        return { x: Math.cos(angle), y: Math.sin(angle) };
    });
    const normal = (grid: number): PointPayload => normals[grid] ?? { x: 0, y: 0 };
    const offsetOf = (grid: number): number => offsets[grid] ?? 0;
    const pairs: Pair[] = [];
    const pairAt = normals.map((): number[] => []);
    for (let first = 0; first < count; first += 1) {
        for (let second = first + 1; second < count; second += 1) {
            const [a, b] = [normal(first), normal(second)];
            const turn = a.x * b.y - a.y * b.x;
            const between = Math.asin(Math.min(1, Math.abs(turn)));
            const [prefix = "", kind = ""] =
                tiles[Math.round((between * count) / Math.PI) - 1] ?? [];
            pairAt[first]![second] = pairs.length;
            pairAt[second]![first] = pairs.length;
            pairs.push({ first, second, turn, prefix, kind });
        }
    }

    function keyFor(grid: number, line: number, otherGrid: number, otherLine: number): number {
        const [low, high] = grid < otherGrid ? [line, otherLine] : [otherLine, line];
        return ((pairAt[grid]?.[otherGrid] ?? 0) * SPAN + low + MIDDLE) * SPAN + high + MIDDLE;
    }

    function linesOf(key: number): [pair: Pair, firstLine: number, secondLine: number] {
        const row = Math.floor(key / SPAN);
        const pair = pairs[Math.floor(row / SPAN)];
        if (!pair) {
            throw new RangeError(`No tile has the number ${key}.`);
        }
        return [pair, (row % SPAN) - MIDDLE, (key % SPAN) - MIDDLE];
    }

    /** Where two lines cross, on the grids and not on the tiling. */
    function crossing({ first, second, turn }: Pair, low: number, high: number): PointPayload {
        const [a, b] = [normal(first), normal(second)];
        const [along, across] = [offsetOf(first) + low, offsetOf(second) + high];
        return { x: (along * b.y - a.y * across) / turn, y: (a.x * across - along * b.x) / turn };
    }

    /** How many lines of a grid a point is past, with a fraction for the way to the next. */
    function past(grid: number, { x, y }: PointPayload): number {
        const { x: nx, y: ny } = normal(grid);
        return nx * x + ny * y - offsetOf(grid);
    }

    /** The tile's own line in two of the grids, and the last line before it in the others. */
    function stepsOf(key: number): number[] {
        const [pair, low, high] = linesOf(key);
        const point = crossing(pair, low, high);
        return normals.map((_, grid) =>
            grid === pair.first ? low : grid === pair.second ? high : Math.floor(past(grid, point)),
        );
    }

    function centerOf(key: number): PointPayload {
        const [{ first, second }] = linesOf(key);
        let x = 0;
        let y = 0;
        for (const [grid, lines] of stepsOf(key).entries()) {
            // The tile lies on both sides of its own lines.
            const steps = grid === first || grid === second ? lines - 0.5 : lines;
            x += steps * normal(grid).x;
            y += steps * normal(grid).y;
        }
        return { x, y };
    }

    function outlineOf(key: number, { x, y }: PointPayload): PointPayload[] {
        const [{ first, second, turn }] = linesOf(key);
        // Always the same way round.
        const [a, b] = turn > 0 ? [normal(first), normal(second)] : [normal(second), normal(first)];
        return [
            [-0.5, -0.5],
            [0.5, -0.5],
            [0.5, 0.5],
            [-0.5, 0.5],
        ].map(([along = 0, across = 0]) => ({
            x: x + along * a.x + across * b.x,
            y: y + along * a.y + across * b.y,
        }));
    }

    /** The next crossings on a line, on either side of where it meets another. */
    function alongLine(grid: number, line: number, other: number, otherLine: number): number[] {
        const point = crossing(
            pairs[pairAt[grid]?.[other] ?? 0]!,
            ...((grid < other ? [line, otherLine] : [otherLine, line]) as [number, number]),
        );
        const { x: nx, y: ny } = normal(grid);
        return [1, -1].map((way) => {
            let nearest = Infinity;
            let found = 0;
            for (let crossed = 0; crossed < count; crossed += 1) {
                if (crossed === grid) {
                    continue;
                }
                const { x, y } = normal(crossed);
                /** Lines of this grid passed per unit of the way. */
                const pace = way * (nx * y - ny * x);
                const at = crossed === other ? otherLine : past(crossed, point);
                const next = pace > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1;
                const distance = (next - at) / pace;
                if (distance < nearest) {
                    nearest = distance;
                    found = keyFor(grid, line, crossed, next);
                }
            }
            return found;
        });
    }

    const middle = normals.reduce<PointPayload>(
        (total, { x, y }, grid) => ({
            x: total.x + (offsetOf(grid) + 0.5) * x,
            y: total.y + (offsetOf(grid) + 0.5) * y,
        }),
        { x: 0, y: 0 },
    );
    /** About where on the grids a point of the tiling is, and how far off that can be. */
    const onGrids = ({ x, y }: PointPayload): PointPayload => ({
        x: ((x + middle.x) * 2) / count,
        y: ((y + middle.y) * 2) / count,
    });
    const slack = 1 / (count * Math.sin(Math.PI / (2 * count))) + 1e-6;

    /** Visit every crossing in an upright rectangle on the grids. */
    function eachCrossing(
        [left, top, right, bottom]: readonly [number, number, number, number],
        visit: (key: number) => void,
    ): void {
        const corners = [
            { x: left, y: top },
            { x: right, y: top },
            { x: left, y: bottom },
            { x: right, y: bottom },
        ];
        const ranges = normals.map((_, grid) => {
            const reached = corners.map((corner) => past(grid, corner));
            return [Math.ceil(Math.min(...reached)), Math.floor(Math.max(...reached))] as const;
        });
        for (const pair of pairs) {
            const { first, second } = pair;
            const [from, to] = ranges[first] ?? [0, -1];
            const [lowest, highest] = ranges[second] ?? [0, -1];
            // One line further along the second grid, a crossing moves by this much.
            const start = crossing(pair, 0, 0);
            const next = crossing(pair, 0, 1);
            const [dx, dy] = [next.x - start.x, next.y - start.y];
            for (let low = from; low <= to; low += 1) {
                const base = crossing(pair, low, 0);
                let least = lowest;
                let most = highest;
                for (const [at, step, near, far] of [
                    [base.x, dx, left, right],
                    [base.y, dy, top, bottom],
                ] as const) {
                    if (Math.abs(step) < 1e-9) {
                        most = at < near || at > far ? -Infinity : most;
                        continue;
                    }
                    const ends = [(near - at) / step, (far - at) / step];
                    least = Math.max(least, Math.ceil(Math.min(...ends)));
                    most = Math.min(most, Math.floor(Math.max(...ends)));
                }
                for (let high = least; high <= most; high += 1) {
                    visit(keyFor(first, low, second, high));
                }
            }
        }
    }

    function at(x: number, y: number): number {
        const { x: gridX, y: gridY } = onGrids({ x, y });
        let best = -Infinity;
        let found = -1;
        eachCrossing([gridX - slack, gridY - slack, gridX + slack, gridY + slack], (key) => {
            const [{ first, second, turn }] = linesOf(key);
            const center = centerOf(key);
            const [dx, dy] = [x - center.x, y - center.y];
            const [a, b] = [normal(first), normal(second)];
            // Along each side, from the middle; the point is inside when neither is past half.
            const along = Math.abs((dx * b.y - dy * b.x) / turn);
            const across = Math.abs((a.x * dy - a.y * dx) / turn);
            const inside = 0.5 - Math.max(along, across);
            if (inside > best) {
                best = inside;
                found = key;
            }
        });
        return found;
    }

    function keysIn({ x, y, width, height }: Parameters<TileSource["keysIn"]>[0]): number[] {
        const found: number[] = [];
        const start = onGrids({ x, y });
        const end = onGrids({ x: x + width, y: y + height });
        eachCrossing([start.x - slack, start.y - slack, end.x + slack, end.y + slack], (key) => {
            const center = centerOf(key);
            if (center.x >= x && center.x < x + width && center.y >= y && center.y < y + height) {
                found.push(key);
            }
        });
        return found;
    }

    /** The numbers of the board's cells; null when one of them is not a tile here. */
    function findBoard(): number[] | null {
        const bucket = (value: number): number => Math.floor(value / BUCKET);
        let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const { center } of cells) {
            left = Math.min(left, center.x);
            top = Math.min(top, center.y);
            right = Math.max(right, center.x);
            bottom = Math.max(bottom, center.y);
        }
        // In every bucket that its rounded center could fall into.
        const buckets = new Map<string, number>();
        for (const key of keysIn({
            x: left - BUCKET,
            y: top - BUCKET,
            width: right - left + 2 * BUCKET,
            height: bottom - top + 2 * BUCKET,
        })) {
            const { x, y } = centerOf(key);
            for (const dx of [-SAME_PLACE, SAME_PLACE]) {
                for (const dy of [-SAME_PLACE, SAME_PLACE]) {
                    buckets.set(`${bucket(x + dx)}:${bucket(y + dy)}`, key);
                }
            }
        }
        const found = cells.flatMap(({ kind, center: { x, y } }) => {
            const key = buckets.get(`${bucket(x)}:${bucket(y)}`);
            if (key === undefined || linesOf(key)[0].kind !== kind) {
                return [];
            }
            const center = centerOf(key);
            return Math.hypot(center.x - x, center.y - y) <= SAME_PLACE ? [key] : [];
        });
        return found.length === cells.length ? found : null;
    }

    function nameByPlace(key: number): string {
        const { x, y } = centerOf(key);
        const [across, down] = [x, y].map((value) => encode(Math.round(value * ID_SCALE)));
        return `${linesOf(key)[0].prefix}:${across}:${down}`;
    }

    function findByPlace(id: string): number | undefined {
        const [, prefix, column = "", row = ""] = CELL_ID.exec(id) ?? [];
        if (prefix === undefined) {
            return undefined;
        }
        const point = { x: decode(column) / ID_SCALE, y: decode(row) / ID_SCALE };
        const onGrid = onGrids(point);
        if (!(Math.hypot(onGrid.x, onGrid.y) <= FARTHEST_NAMED)) {
            return undefined;
        }
        const key = at(point.x, point.y);
        const center = centerOf(key);
        return linesOf(key)[0].prefix === prefix &&
            Math.hypot(center.x - point.x, center.y - point.y) <= SAME_PLACE
            ? key
            : undefined;
    }

    function nameByLines(key: number): string {
        const [{ first, second, prefix }] = linesOf(key);
        const { x, y } = centerOf(key);
        // Tiles in the middle between two sectors all go to the same side.
        const sector = Math.floor(((Math.atan2(y, x) / Math.PI) * count - 1) / 2 + 1e-9);
        const lines = stepsOf(key).map(encode).join("_");
        return `${prefix}:${(sector + count) % count}:${first}${second}:${lines}`;
    }

    function findByLines(id: string): number | undefined {
        const [, first, second, lines = ""] = LINE_ID.exec(id) ?? [];
        const pair = pairs[pairAt[Number(first)]?.[Number(second)] ?? -1];
        const steps = lines.split("_").map(decode);
        const [low = NaN, high = NaN] = pair ? [steps[pair.first], steps[pair.second]] : [];
        if (!pair || !(Math.max(Math.abs(low), Math.abs(high)) <= FARTHEST_NAMED)) {
            return undefined;
        }
        const { x, y } = crossing(pair, low, high);
        if (Math.hypot(x, y) > FARTHEST_NAMED) {
            return undefined;
        }
        const key = keyFor(pair.first, low, pair.second, high);
        // The sector adds nothing, and rounding decides it for a tile between two of them.
        const withoutSector = (name: string): string => name.replace(/:\d:/, ":");
        return withoutSector(nameByLines(key)) === withoutSector(id) ? key : undefined;
    }

    const [nameOf, find] = grids.ids_count_lines
        ? [nameByLines, findByLines]
        : [nameByPlace, findByPlace];
    const names = new Map<string, number>();
    const board = findBoard();
    if (!board) {
        return null;
    }
    cells.forEach(({ id }, index) => names.set(id, board[index]!));
    const onBoard = new Map(board.map((key, index) => [key, index]));

    return {
        board,
        keyOf: (id) => names.get(id) ?? find(id),
        idOf: (key) => cells[onBoard.get(key) ?? -1]?.id ?? nameOf(key),
        kindOf: (key) => linesOf(key)[0].kind,
        centerOf,
        outlineOf: (key) => outlineOf(key, centerOf(key)),
        neighborsOf(key): number[] {
            const [{ first, second }, low, high] = linesOf(key);
            return [...alongLine(first, low, second, high), ...alongLine(second, high, first, low)];
        },
        at,
        keysIn,
    };
}
