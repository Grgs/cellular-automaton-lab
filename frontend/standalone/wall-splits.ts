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

import type { PointPayload, TilingSplits, TopologyPreview } from "../types/domain.js";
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

type PlacedTile = TilingSplits["start"][number];

/** Where a piece lies in a larger tile, and how many tiles come before its own. */
interface Piece extends PointPayload {
    readonly tile: number;
    /** The same place as the tiling's data gives it, which is exact where that counts steps. */
    readonly place: readonly number[];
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

function add(one: readonly number[], other: readonly number[]): number[] {
    return one.map((value, at) => value + other[at]!);
}

function isSamePlace(one: PointPayload, other: PointPayload): boolean {
    return Math.hypot(one.x - other.x, one.y - other.y) <= SAME_PLACE;
}

/** The middle of a tile's area, which is where Python puts its center. */
function centerOfMass(outline: readonly PointPayload[]): PointPayload {
    let [x, y, doubleArea] = [0, 0, 0];
    for (const [side, from] of outline.entries()) {
        const to = outline[(side + 1) % outline.length]!;
        const cross = from.x * to.y - to.x * from.y;
        x += (from.x + to.x) * cross;
        y += (from.y + to.y) * cross;
        doubleArea += cross;
    }
    return { x: x / (3 * doubleArea), y: y / (3 * doubleArea) };
}

/** How far inside an outline a point is; less than zero outside it. */
function depthInside(outline: readonly PointPayload[], { x, y }: PointPayload): number {
    let nearest = Infinity;
    let isInside = false;
    for (const [side, from] of outline.entries()) {
        const to = outline[(side + 1) % outline.length]!;
        const [dx, dy] = [to.x - from.x, to.y - from.y];
        const along = ((x - from.x) * dx + (y - from.y) * dy) / (dx * dx + dy * dy);
        const on = Math.min(1, Math.max(0, along));
        nearest = Math.min(nearest, Math.hypot(from.x + on * dx - x, from.y + on * dy - y));
        // Inside, a line to one side crosses the outline an odd number of times.
        if (from.y > y !== to.y > y && x < from.x + ((y - from.y) / dy) * dx) {
            isInside = !isInside;
        }
    }
    return isInside ? nearest : -nearest;
}

/** Whether some side of one outline runs along a side of the other, if only for a part. */
function shareSide(one: readonly PointPayload[], other: readonly PointPayload[]): boolean {
    return one.some((from, side) => {
        const to = one[(side + 1) % one.length]!;
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length];
        const seen = other.map(({ x, y }) => ({
            along: (x - from.x) * dx + (y - from.y) * dy,
            isOnLine: Math.abs((y - from.y) * dx - (x - from.x) * dy) <= SAME_PLACE,
        }));
        return seen.some((start, at) => {
            const end = seen[(at + 1) % seen.length]!;
            const first = Math.max(0, Math.min(start.along, end.along));
            const last = Math.min(length, Math.max(start.along, end.along));
            return start.isOnLine && end.isOnLine && last - first > SAME_PLACE;
        });
    });
}

/** Null for a tiling without splits, or a board that is not a part of it. */
export function createSplitTiles({
    cells,
    splits,
}: Pick<TopologyPreview, "cells" | "splits">): TileSource | null {
    if (!splits) {
        return null;
    }
    const { growth, shift, tiles } = splits;
    const directions = splits.directions ?? [
        [1, 0],
        [0, 1],
    ];

    function pointAt(place: readonly number[]): PointPayload {
        let [x, y] = [0, 0];
        for (const [at, [dx, dy]] of directions.entries()) {
            x += place[at]! * dx;
            y += place[at]! * dy;
        }
        return { x, y };
    }

    function grow([tile, ...place]: PlacedTile): PlacedTile {
        if (typeof growth === "number") {
            return [tile, ...place.map((value) => value * growth)];
        }
        const grown = growth.map((steps, at) => steps.map((step) => step * place[at]!));
        return [tile, ...grown.reduce(add)];
    }

    /** Where a tile around the middle has to be, for its pieces to be there again. */
    function growStart(placed: PlacedTile): PlacedTile {
        const [tile, ...place] = grow(placed);
        return [tile, ...(shift ? add(place, shift) : place)];
    }

    const shapes = tiles.map(({ shape }) => {
        if (!shape) {
            return undefined;
        }
        const outline = shape.outline.map(pointAt);
        return { ...shape, outline, center: centerOfMass(outline) };
    });
    type Shape = NonNullable<(typeof shapes)[number]>;

    function join(pieces: readonly PlacedTile[], wholes: readonly Whole[]): Whole {
        let count = 0;
        const found: Piece[] = [];
        for (const [tile, ...place] of pieces) {
            const own = wholes[tile]!.count;
            if (own > 0) {
                found.push({ tile, place, ...pointAt(place), before: count });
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
            box: boxAround((shape?.outline ?? []).map(({ x, y }) => [x, y, x, y])),
        })),
    ];
    let start = splits.start;
    let splitting = tiles.map(({ pieces }) => pieces);
    let everything = join(start, levels[0]!);
    for (;;) {
        const smaller = levels.at(-1)!;
        const larger = splitting.map((pieces) => join(pieces, smaller));
        start = start.map(growStart);
        const next = join(start, larger);
        if (next.count > Number.MAX_SAFE_INTEGER) {
            break;
        }
        levels.push(larger);
        splitting = splitting.map((pieces) => pieces.map(grow));
        everything = next;
    }

    /** The tile with a number, and where its own corner is. */
    function find(key: number): { shape: Shape; place: readonly number[] } & PointPayload {
        if (!(key >= 0 && key < everything.count)) {
            throw new RangeError(`No tile has the number ${key}.`);
        }
        let rest = key;
        let place: readonly number[] = directions.map(() => 0);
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
            place = add(place, piece.place);
            tile = piece.tile;
            whole = levels[level]![tile]!;
        }
        return { shape: shapes[tile]!, place, ...pointAt(place) };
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
        return shape.outline.map((corner) => ({ x: x + corner.x, y: y + corner.y }));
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
                const inside = depthInside(shapes[tile]!.outline, { x: x - ownX, y: y - ownY });
                if (inside > best) {
                    best = inside;
                    found = key;
                }
            },
        );
        return best >= -SAME_PLACE ? found : -1;
    }

    /** The tiles that have a side, or a part of one, in common with this one. */
    function neighborsOf(key: number): number[] {
        const corners = outlineOf(key);
        const found: number[] = [];
        const [left, top, right, bottom] = boxAround(corners.map(({ x, y }) => [x, y, x, y]));
        eachIn(
            [left - SAME_PLACE, top - SAME_PLACE, right + SAME_PLACE, bottom + SAME_PLACE],
            (other, tile, x, y) => {
                const outline = shapes[tile]!.outline.map((own) => ({
                    x: x + own.x,
                    y: y + own.y,
                }));
                if (other !== key && shareSide(corners, outline)) {
                    found.push(other);
                }
            },
        );
        return found;
    }

    function nameOf(key: number): string {
        const { shape, place, x, y } = find(key);
        const write = shape.decimals ? encodeDecimals : encode;
        const points = shape.named
            ?.map(pointAt)
            .flatMap((at) => [write(x + at.x), write(y + at.y)]);
        return [shape.prefix, ...(points ?? place)].join(":");
    }

    /** The own corner of the tile that these parts of an id name, if they are well formed. */
    function cornerFrom(texts: readonly string[], shape: Shape): PointPayload | undefined {
        if (!shape.named) {
            const isWhole = texts.every((text) => /^(0|-?[1-9]\d*)$/.test(text));
            return isWhole && texts.length === directions.length
                ? pointAt(texts.map(Number))
                : undefined;
        }
        const numbers = texts.map((text) => decode(text, shape.decimals));
        const named = shape.named.map(pointAt);
        const x = numbers[0]! - named[0]!.x;
        const y = (numbers[1] ?? NaN) - named[0]!.y;
        const isNamed =
            numbers.length === 2 * named.length &&
            named.every((own, point) =>
                isSamePlace(
                    { x: x + own.x, y: y + own.y },
                    { x: numbers[2 * point]!, y: numbers[2 * point + 1]! },
                ),
            );
        return isNamed ? { x, y } : undefined;
    }

    function findNamed(id: string): number | undefined {
        for (const shape of shapes) {
            if (!shape || !id.startsWith(`${shape.prefix}:`)) {
                continue;
            }
            const corner = cornerFrom(id.slice(shape.prefix.length + 1).split(":"), shape);
            if (!corner || !(Math.hypot(corner.x, corner.y) <= FARTHEST_NAMED)) {
                continue;
            }
            const key = at(corner.x + shape.center.x, corner.y + shape.center.y);
            if (key < 0) {
                continue;
            }
            const tile = find(key);
            // Other steps can lead very close to the same place, so those have to be the same.
            const isNamed = shape.named ? isSamePlace(tile, corner) : nameOf(key) === id;
            if (tile.shape === shape && isNamed) {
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
