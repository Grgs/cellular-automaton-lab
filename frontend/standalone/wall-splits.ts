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

/** The cosine and the sine of how a tile is turned; undefined when it is not. */
type Turn = readonly [number, number] | undefined;

/** Where a piece lies in a larger tile, and how many tiles come before its own. */
interface Piece extends PointPayload {
    readonly tile: number;
    readonly turn: Turn;
    /** The same place as the tiling's data gives it, which is exact where that counts steps. */
    readonly place: readonly number[];
    readonly before: number;
}

/** A tile that has been split a number of times. */
interface Whole {
    readonly pieces: readonly Piece[];
    readonly count: number;
    /** What its tiles reach over, seen from its own corner, and however it is turned. */
    readonly box: Box;
}

function boxAround(boxes: readonly Box[]): Box {
    const side = (at: 0 | 1 | 2 | 3): number[] => boxes.map((box) => box[at]);
    return [Math.min(...side(0)), Math.min(...side(1)), Math.max(...side(2)), Math.max(...side(3))];
}

function squareAround(reach: number): Box {
    return [-reach, -reach, reach, reach];
}

function turned({ x, y }: PointPayload, turn: Turn): PointPayload {
    return turn ? { x: x * turn[0] - y * turn[1], y: x * turn[1] + y * turn[0] } : { x, y };
}

/** One turn and then another. */
function turnedOn(turn: Turn, by: Turn): Turn {
    if (!turn || !by) {
        return turn ?? by;
    }
    const { x, y } = turned({ x: turn[0], y: turn[1] }, by);
    return [x, y];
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

    const isTurning = splits.start.some((placed) => placed.length > 1 + directions.length);

    function grow([tile, ...rest]: PlacedTile, move?: readonly number[]): PlacedTile {
        const place = rest.slice(0, directions.length);
        const grown =
            typeof growth === "number"
                ? place.map((value) => value * growth)
                : growth.map((steps, at) => steps.map((step) => step * place[at]!)).reduce(add);
        return [tile, ...(move ? add(grown, move) : grown), ...rest.slice(directions.length)];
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
        for (const [tile, ...rest] of pieces) {
            const own = wholes[tile]!.count;
            if (own > 0) {
                const place = isTurning ? rest.slice(0, 2) : rest;
                const turn: Turn = isTurning ? [rest[2]!, rest[3]!] : undefined;
                found.push({ tile, turn, place, ...pointAt(place), before: count });
                count += own;
            }
        }
        if (isTurning) {
            const reach = found.map(({ tile, x, y }) => Math.hypot(x, y) + wholes[tile]!.box[2]);
            return { pieces: found, count, box: squareAround(Math.max(...reach)) };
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
        shapes.map((shape) => {
            const corners = shape?.outline ?? [];
            const box = isTurning
                ? squareAround(Math.max(...corners.map(({ x, y }) => Math.hypot(x, y))))
                : boxAround(corners.map(({ x, y }) => [x, y, x, y]));
            return { pieces: [], count: shape ? 1 : 0, box };
        }),
    ];
    let start = splits.start;
    let splitting = tiles.map(({ pieces }) => pieces);
    let everything = join(start, levels[0]!);
    for (;;) {
        const smaller = levels.at(-1)!;
        const larger = splitting.map((pieces) => join(pieces, smaller));
        // The tiles around the middle have to move, for their pieces to be there again.
        start = start.map((placed) => grow(placed, shift));
        const next = join(start, larger);
        if (next.count > Number.MAX_SAFE_INTEGER) {
            break;
        }
        levels.push(larger);
        splitting = splitting.map((pieces) => pieces.map((piece) => grow(piece)));
        everything = next;
    }

    /** The tile with a number, where its own corner is, and how it is turned. */
    function find(
        key: number,
    ): { shape: Shape; place: readonly number[]; turn: Turn } & PointPayload {
        if (!(key >= 0 && key < everything.count)) {
            throw new RangeError(`No tile has the number ${key}.`);
        }
        let rest = key;
        let place: readonly number[] = directions.map(() => 0);
        let turn: Turn;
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
            if (isTurning) {
                const { x, y } = turned(piece, turn);
                place = add(place, [x, y]);
                turn = turnedOn(turn, piece.turn);
            } else {
                place = add(place, piece.place);
            }
            tile = piece.tile;
            whole = levels[level]![tile]!;
        }
        return { shape: shapes[tile]!, place, turn, ...pointAt(place) };
    }

    /** Where a point of a tile is that has its own corner there. */
    function pointOf(own: PointPayload, x: number, y: number, turn: Turn): PointPayload {
        const point = turned(own, turn);
        return { x: x + point.x, y: y + point.y };
    }

    /** Visit every tile whose own upright rectangle meets this one. */
    function eachIn(
        [left, top, right, bottom]: Box,
        visit: (key: number, tile: number, x: number, y: number, turn: Turn) => void,
    ): void {
        function split(
            { pieces }: Whole,
            level: number,
            x: number,
            y: number,
            turn: Turn,
            key: number,
        ): void {
            for (const piece of pieces) {
                const whole = levels[level]![piece.tile]!;
                const { x: ownX, y: ownY } = pointOf(piece, x, y, turn);
                const first = key + piece.before;
                if (
                    ownX + whole.box[0] > right ||
                    ownY + whole.box[1] > bottom ||
                    ownX + whole.box[2] < left ||
                    ownY + whole.box[3] < top
                ) {
                    continue;
                }
                if (level === 0) {
                    visit(first, piece.tile, ownX, ownY, turnedOn(turn, piece.turn));
                } else {
                    split(whole, level - 1, ownX, ownY, turnedOn(turn, piece.turn), first);
                }
            }
        }
        split(everything, levels.length - 1, 0, 0, undefined, 0);
    }

    function centerOf(key: number): PointPayload {
        const { shape, x, y, turn } = find(key);
        return pointOf(shape.center, x, y, turn);
    }

    function outlineOf(key: number): PointPayload[] {
        const { shape, x, y, turn } = find(key);
        return shape.outline.map((corner) => pointOf(corner, x, y, turn));
    }

    function keysIn({ x, y, width, height }: Parameters<TileSource["keysIn"]>[0]): number[] {
        const found: number[] = [];
        eachIn([x, y, x + width, y + height], (key, tile, ownX, ownY, turn) => {
            const center = pointOf(shapes[tile]!.center, ownX, ownY, turn);
            if (center.x >= x && center.x < x + width && center.y >= y && center.y < y + height) {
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
            (key, tile, ownX, ownY, turn) => {
                const point = turned({ x: x - ownX, y: y - ownY }, turn && [turn[0], -turn[1]]);
                const inside = depthInside(shapes[tile]!.outline, point);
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
            (other, tile, x, y, turn) => {
                const outline = shapes[tile]!.outline.map((own) => pointOf(own, x, y, turn));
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
