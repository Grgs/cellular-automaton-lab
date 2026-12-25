/**
 * The tiles, at any place, of a tiling whose large tiles split into smaller ones.
 *
 * Splitting the tiles around the middle again and again, and growing them each time,
 * gives larger and larger parts of one tiling. So the whole tiling, as far as anyone
 * can go, is the pieces of a few huge tiles. Only those that reach into a view have to
 * be split. How many tiles each piece ends up as is known beforehand, so counting past
 * the pieces before it gives a tile its number, and the number leads back to the tile.
 * The generators in `backend/simulation` build the board by the same splitting.
 *
 * `tests/unit/test_wall_engine_parity.py` runs this file directly in Node, so keep
 * its imports type-only.
 */

import type { PointPayload, SplitShape, TopologyPreview } from "../types/domain.js";
import type { TileSource } from "./wall-plane.js";

/** How far out ids are read, in units; the rest is room to run into. */
const FARTHEST_NAMED = 500_000;
/** How far a point may be from the rounded one in an id or on the board. */
const SAME_PLACE = 1e-4;
/** Ids without decimals hold whole numbers of this many to the unit. */
const ID_SCALE = 1_000_000;
const DECIMALS = 6;

/** The left, top, right and bottom of an upright rectangle. */
type Box = readonly [number, number, number, number];

/** Where a piece lies in a larger tile, and how many tiles come before its own. */
interface Piece {
    readonly tile: number;
    readonly x: number;
    readonly y: number;
    readonly before: number;
}

/** A tile that has been split a number of times. */
interface Whole {
    readonly pieces: readonly Piece[];
    readonly count: number;
    /** What its tiles reach over, seen from its own corner. */
    readonly box: Box;
}

function boxAround(boxes: readonly Box[]): Box {
    const side = (at: 0 | 1 | 2 | 3): number[] => boxes.map((box) => box[at]);
    return [Math.min(...side(0)), Math.min(...side(1)), Math.max(...side(2)), Math.max(...side(3))];
}

function encode(value: number): string {
    const whole = Math.round(value * ID_SCALE);
    return whole === 0 ? "0" : `${whole < 0 ? "n" : "p"}${Math.abs(whole)}`;
}

function encodeDecimals(value: number): string {
    const rounded = Number(value.toFixed(DECIMALS));
    // As Python writes them, but without a sign on zero.
    return Number.isInteger(rounded) ? `${rounded === 0 ? 0 : rounded}.0` : String(rounded);
}

/** The number that a part of an id stands for; NaN when it is not one. */
function decode(text: string, decimals: boolean | undefined): number {
    if (decimals) {
        return /^-?\d+\.\d+$/.test(text) ? Number(text) : NaN;
    }
    return /^([pn]\d+|0)$/.test(text)
        ? ((text.startsWith("n") ? -1 : 1) * Number(text.replace(/\D/, ""))) / ID_SCALE
        : NaN;
}

function isSamePlace(one: PointPayload, other: PointPayload): boolean {
    return Math.hypot(one.x - other.x, one.y - other.y) <= SAME_PLACE;
}

/** Null for a tiling without splits, or a board that is not a part of it. */
export function createSplitTiles({
    cells,
    splits,
}: Pick<TopologyPreview, "cells" | "splits">): TileSource | null {
    if (!splits) {
        return null;
    }
    const { growth, tiles } = splits;
    const shapes = tiles.map(({ shape }) => {
        if (!shape) {
            return undefined;
        }
        const total = shape.outline.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
        // The board's tiles have their centers in the middle of their corners.
        const [x, y] = total.map((sum) => sum / shape.outline.length) as [number, number];
        return { ...shape, center: { x, y } };
    });

    function join(
        pieces: readonly (readonly [tile: number, x: number, y: number])[],
        scale: number,
        wholes: readonly Whole[],
    ): Whole {
        let count = 0;
        const found: Piece[] = [];
        for (const [tile, x, y] of pieces) {
            const own = wholes[tile]!.count;
            if (own > 0) {
                found.push({ tile, x: x * scale, y: y * scale, before: count });
                count += own;
            }
        }
        const box = boxAround(
            found.map(({ tile, x, y }) => {
                const [left, top, right, bottom] = wholes[tile]!.box;
                return [left + x, top + y, right + x, bottom + y];
            }),
        );
        return { pieces: found, count, box };
    }

    /** Every tile after no splits, one, two and so on, as far as numbers can count them. */
    const levels: Whole[][] = [
        shapes.map((shape) => ({
            pieces: [],
            count: shape ? 1 : 0,
            box: boxAround((shape?.outline ?? []).map(([x, y]) => [x, y, x, y])),
        })),
    ];
    let scale = 1;
    let everything = join(splits.start, scale, levels[0]!);
    for (;;) {
        const smaller = levels.at(-1)!;
        const larger = tiles.map(({ pieces }) => join(pieces, scale, smaller));
        const next = join(splits.start, scale * growth, larger);
        if (next.count > Number.MAX_SAFE_INTEGER) {
            break;
        }
        levels.push(larger);
        scale *= growth;
        everything = next;
    }

    /** The tile with a number, and where its own corner is. */
    function find(key: number): { shape: SplitShape & { center: PointPayload } } & PointPayload {
        if (!(key >= 0 && key < everything.count)) {
            throw new RangeError(`No tile has the number ${key}.`);
        }
        let [x, y, rest] = [0, 0, key];
        let tile = -1;
        let whole = everything;
        for (let level = levels.length - 1; level >= 0; level -= 1) {
            const { pieces } = whole;
            let at = pieces.length - 1;
            while (pieces[at]!.before > rest) {
                at -= 1;
            }
            const piece = pieces[at]!;
            rest -= piece.before;
            x += piece.x;
            y += piece.y;
            tile = piece.tile;
            whole = levels[level]![tile]!;
        }
        return { shape: shapes[tile]!, x, y };
    }

    /** Visit every tile whose own upright rectangle meets this one. */
    function eachIn(
        [left, top, right, bottom]: Box,
        visit: (key: number, tile: number, x: number, y: number) => void,
    ): void {
        function split({ pieces }: Whole, level: number, x: number, y: number, key: number): void {
            for (const piece of pieces) {
                const whole = levels[level]![piece.tile]!;
                const [ownX, ownY, first] = [x + piece.x, y + piece.y, key + piece.before];
                if (
                    ownX + whole.box[0] > right ||
                    ownY + whole.box[1] > bottom ||
                    ownX + whole.box[2] < left ||
                    ownY + whole.box[3] < top
                ) {
                    continue;
                }
                if (level === 0) {
                    visit(first, piece.tile, ownX, ownY);
                } else {
                    split(whole, level - 1, ownX, ownY, first);
                }
            }
        }
        split(everything, levels.length - 1, 0, 0, 0);
    }

    function centerOf(key: number): PointPayload {
        const { shape, x, y } = find(key);
        return { x: x + shape.center.x, y: y + shape.center.y };
    }

    function outlineOf(key: number): PointPayload[] {
        const { shape, x, y } = find(key);
        return shape.outline.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
    }

    function keysIn({ x, y, width, height }: Parameters<TileSource["keysIn"]>[0]): number[] {
        const found: number[] = [];
        eachIn([x, y, x + width, y + height], (key, tile, ownX, ownY) => {
            const { center } = shapes[tile]!;
            const [centerX, centerY] = [ownX + center.x, ownY + center.y];
            if (centerX >= x && centerX < x + width && centerY >= y && centerY < y + height) {
                found.push(key);
            }
        });
        return found;
    }

    function at(x: number, y: number): number {
        let best = -Infinity;
        let found = -1;
        eachIn(
            [x - SAME_PLACE, y - SAME_PLACE, x + SAME_PLACE, y + SAME_PLACE],
            (key, tile, ownX, ownY) => {
                const { outline } = shapes[tile]!;
                // How far inside every side it is; sides go round the same way.
                const inside = Math.min(
                    ...outline.map(([fromX, fromY], side) => {
                        const [toX, toY] = outline[(side + 1) % outline.length]!;
                        const [dx, dy] = [toX - fromX, toY - fromY];
                        const across = dx * (y - ownY - fromY) - dy * (x - ownX - fromX);
                        return across / Math.hypot(dx, dy);
                    }),
                );
                if (inside > best) {
                    best = inside;
                    found = key;
                }
            },
        );
        return best >= -SAME_PLACE ? found : -1;
    }

    /** The tiles that have two corners in common with this one, and so a side. */
    function neighborsOf(key: number): number[] {
        const corners = outlineOf(key);
        const found: number[] = [];
        const [left, top, right, bottom] = boxAround(corners.map(({ x, y }) => [x, y, x, y]));
        eachIn(
            [left - SAME_PLACE, top - SAME_PLACE, right + SAME_PLACE, bottom + SAME_PLACE],
            (other, tile, x, y) => {
                const shared = shapes[tile]!.outline.filter(([dx, dy]) =>
                    corners.some((corner) => isSamePlace(corner, { x: x + dx, y: y + dy })),
                );
                if (other !== key && shared.length > 1) {
                    found.push(other);
                }
            },
        );
        return found;
    }

    function nameOf(key: number): string {
        const { shape, x, y } = find(key);
        const write = shape.decimals ? encodeDecimals : encode;
        const points = shape.named.flatMap(([dx, dy]) => [write(x + dx), write(y + dy)]);
        return [shape.prefix, ...points].join(":");
    }

    function findNamed(id: string): number | undefined {
        for (const shape of shapes) {
            if (!shape || !id.startsWith(`${shape.prefix}:`)) {
                continue;
            }
            const numbers = id
                .slice(shape.prefix.length + 1)
                .split(":")
                .map((text) => decode(text, shape.decimals));
            const [first] = shape.named;
            const x = numbers[0]! - first![0];
            const y = (numbers[1] ?? NaN) - first![1];
            const isNamed =
                numbers.length === 2 * shape.named.length &&
                Math.hypot(x, y) <= FARTHEST_NAMED &&
                shape.named.every(([dx, dy], point) =>
                    isSamePlace(
                        { x: x + dx, y: y + dy },
                        { x: numbers[2 * point]!, y: numbers[2 * point + 1]! },
                    ),
                );
            if (!isNamed) {
                continue;
            }
            const key = at(x + shape.center.x, y + shape.center.y);
            const tile = key < 0 ? undefined : find(key);
            if (tile?.shape === shape && isSamePlace(tile, { x, y })) {
                return key;
            }
        }
        return undefined;
    }

    const board = cells.flatMap(({ kind, center }) => {
        const key = at(center.x, center.y);
        return key >= 0 && find(key).shape.kind === kind && isSamePlace(centerOf(key), center)
            ? [key]
            : [];
    });
    if (board.length !== cells.length) {
        return null;
    }
    const names = new Map(cells.map(({ id }, index) => [id, board[index]!]));
    const ids = new Map(cells.map(({ id }, index) => [board[index]!, id]));

    return {
        board,
        keyOf: (id) => names.get(id) ?? findNamed(id),
        idOf: (key) => ids.get(key) ?? nameOf(key),
        kindOf: (key) => find(key).shape.kind,
        centerOf,
        outlineOf,
        neighborsOf,
        at,
        keysIn,
    };
}
