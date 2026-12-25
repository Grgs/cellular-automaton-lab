/**
 * The tiles, at any place, of Socolar's tiling of hexagons, squares and rhombs.
 *
 * Every corner and center is a sum of whole steps in four directions, 30 degrees
 * apart, so four whole numbers say exactly where it is. A second reading of the same
 * four numbers, with the steps in other directions, gives the place an image. A
 * center belongs to a tile when its image lies within that tile's window, a triangle
 * or a four-sided shape, so nothing depends on the tiles laid before.
 * `backend/simulation/aperiodic_socolar_hexagonal.py` builds the board the same way,
 * and explains where the windows come from.
 *
 * `tests/unit/test_wall_engine_parity.py` runs this file directly in Node, so keep
 * its imports type-only.
 */

import type { Place, PointPayload, TileWindow, TopologyPreview } from "../types/domain.js";
import type { TileSource } from "./wall-plane.js";

/** Steps along one direction, with none in the middle. */
const SPAN = 2 ** 20;
const MIDDLE = SPAN / 2;
/** How far out ids are read, in steps; the rest is room to run into. */
const FARTHEST_NAMED = MIDDLE - 10_000;
/** Once two of the numbers are known, each of the others is one of this many. */
const CHOICES = 16;
const CELL_ID = /^(.*):(-?\d+):(-?\d+):(-?\d+):(-?\d+)$/;
/** How far a board's rounded center may be from the exact one. */
const SAME_PLACE = 1e-4;
const ROOT = Math.sqrt(3);
/** Twice the cosine of each twelfth of a turn, as p + q times the root of 3. */
const COSINES = [
    [2, 0],
    [0, 1],
    [1, 0],
    [0, 0],
    [-1, 0],
    [0, -1],
    [-2, 0],
    [0, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
    [0, 1],
] as const;
/** Where the four steps point in an image, in twelfths of a turn. */
const IMAGE_STEPS = [0, 5, 10, 3] as const;
/** All windows lie between these, across and up. */
const [LEFT, RIGHT, BOTTOM, TOP] = [-1.5, 5.25, -3.9, 2.9];

/** Whether p + q times the root of 3 is at most zero, without rounding. */
function atMostZero(p: number, q: number): boolean {
    if (p <= 0 && q <= 0) {
        return true;
    }
    if (p >= 0 && q >= 0) {
        return false;
    }
    return p > 0 ? p * p <= 3 * q * q : p * p >= 3 * q * q;
}

function add([a, b, c, d]: Place, [e, f, g, h]: Place): Place {
    return [a + e, b + f, c + g, d + h];
}

function subtract([a, b, c, d]: Place, [e, f, g, h]: Place): Place {
    return [a - e, b - f, c - g, d - h];
}

/** Steps are half as long as a tile's side, so that centers are whole too. */
function pointOf([a, b, c, d]: Place): PointPayload {
    return { x: (2 * a + c + b * ROOT) / 4, y: (2 * d + b + c * ROOT) / 4 };
}

/** The first number from `least` up that is a multiple of `every` away from `one`. */
function firstFrom(least: number, one: number, every: number): number {
    return one + Math.ceil((least - one) / every) * every;
}

/** Null for a tiling without windows, or a board that is not a part of it. */
export function createWindowTiles({
    cells,
    windows,
}: Pick<TopologyPreview, "cells" | "windows">): TileSource | null {
    if (!windows) {
        return null;
    }
    /** Per tile and side of its window: what each step adds to both parts, and their limit. */
    const limits = windows.map((tile) =>
        tile.limits.map(([direction, p, q]) => ({
            steps: IMAGE_STEPS.map((step) => COSINES[(direction - step + 12) % 12]!),
            p,
            q,
        })),
    );
    const sides = windows.map(({ outline }) =>
        outline.map((from, at) => [from, outline[(at + 1) % outline.length]!] as const),
    );
    /** Per tile and side: the tiles that could lie there, and how far away. One of them does. */
    const beyond = sides.map((own) =>
        own.map(([from, to]) =>
            sides.flatMap((others, tile) =>
                others.flatMap(([start, end]): [tile: number, step: Place][] => {
                    // The other tile's side runs the other way.
                    const step = subtract(to, start);
                    return add(end, step).every((value, at) => value === from[at])
                        ? [[tile, step]]
                        : [];
                }),
            ),
        ),
    );

    function isInWindow(tile: number, place: Place): boolean {
        return (limits[tile] ?? []).every((limit) => {
            let p = -limit.p;
            let q = -limit.q;
            limit.steps.forEach(([whole, root], at) => {
                p += whole * place[at]!;
                q += root * place[at]!;
            });
            return atMostZero(p, q);
        });
    }

    function isTile(tile: number, place: Place): boolean {
        // Tiles alike in shape and turn are whole patterns of steps apart.
        const [a, b, c, d] = subtract(place, windows![tile]!.place);
        return (
            b % 2 === 0 &&
            c % 2 === 0 &&
            (a - c) % 6 === 0 &&
            (d - b) % 6 === 0 &&
            isInWindow(tile, place)
        );
    }

    /** Where the first and last number would be if the image were in the middle. */
    const usual = (b: number, c: number): [a: number, d: number] => [
        (b * ROOT - c) / 2,
        (c * ROOT - b) / 2,
    ];

    function keyFor(tile: number, [a, b, c, d]: Place): number {
        const [nearA, nearD] = usual(b, c).map(Math.round) as [number, number];
        const choice =
            (tile * CHOICES + a - nearA + CHOICES / 2) * CHOICES + d - nearD + CHOICES / 2;
        return (choice * SPAN + b + MIDDLE) * SPAN + c + MIDDLE;
    }

    function placeOf(key: number): [tile: TileWindow, place: Place, index: number] {
        const row = Math.floor(key / SPAN);
        const choice = Math.floor(row / SPAN);
        const index = Math.floor(choice / CHOICES / CHOICES);
        const tile = windows![index];
        if (!tile) {
            throw new RangeError(`No tile has the number ${key}.`);
        }
        const [b, c] = [(row % SPAN) - MIDDLE, (key % SPAN) - MIDDLE];
        const [nearA, nearD] = usual(b, c).map(Math.round) as [number, number];
        const a = nearA + (Math.floor(choice / CHOICES) % CHOICES) - CHOICES / 2;
        return [tile, [a, b, c, nearD + (choice % CHOICES) - CHOICES / 2], index];
    }

    const centerOf = (key: number): PointPayload => pointOf(placeOf(key)[1]);

    function outlineOf(key: number): PointPayload[] {
        const [{ outline }, place] = placeOf(key);
        return outline.map((corner) => pointOf(add(place, corner)));
    }

    function keysIn({ x, y, width, height }: Parameters<TileSource["keysIn"]>[0]): number[] {
        const found: number[] = [];
        // A place and its image together leave few choices for each of the numbers.
        const [firstB, lastB] = [(2 * x - RIGHT) / ROOT, (2 * (x + width) - LEFT) / ROOT];
        const [firstC, lastC] = [(2 * y - TOP) / ROOT, (2 * (y + height) - BOTTOM) / ROOT];
        for (const [tile, { place: one }] of windows!.entries()) {
            for (let b = firstFrom(firstB, one[1], 2); b <= lastB; b += 2) {
                for (let c = firstFrom(firstC, one[2], 2); c <= lastC; c += 2) {
                    const [nearA, nearD] = usual(b, c);
                    const [oneA, oneD] = [one[0] + c - one[2], one[3] + b - one[1]];
                    for (let a = firstFrom(nearA + LEFT, oneA, 6); a <= nearA + RIGHT; a += 6) {
                        for (let d = firstFrom(nearD + BOTTOM, oneD, 6); d <= nearD + TOP; d += 6) {
                            const place: Place = [a, b, c, d];
                            const center = pointOf(place);
                            if (
                                center.x >= x &&
                                center.x < x + width &&
                                center.y >= y &&
                                center.y < y + height &&
                                isInWindow(tile, place)
                            ) {
                                found.push(keyFor(tile, place));
                            }
                        }
                    }
                }
            }
        }
        return found;
    }

    function at(x: number, y: number): number {
        let best = -Infinity;
        let found = -1;
        // No corner is further than a side from the center.
        for (const key of keysIn({ x: x - 1.01, y: y - 1.01, width: 2.02, height: 2.02 })) {
            const outline = outlineOf(key);
            // Sides have length 1 and go round the same way, so this is how far inside it is.
            const inside = Math.min(
                ...outline.map((from, side) => {
                    const to = outline[(side + 1) % outline.length]!;
                    return (to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x);
                }),
            );
            if (inside > best) {
                best = inside;
                found = key;
            }
        }
        return found;
    }

    function idOf(key: number): string {
        const [{ prefix }, place] = placeOf(key);
        return `${prefix}:${place.join(":")}`;
    }

    function keyOf(id: string): number | undefined {
        const [, prefix, ...numbers] = CELL_ID.exec(id) ?? [];
        const [a = NaN, b = NaN, c = NaN, d = NaN] = numbers.map(Number);
        const place: Place = [a, b, c, d];
        if (!(Math.max(Math.abs(b), Math.abs(c)) <= FARTHEST_NAMED)) {
            return undefined;
        }
        const tile = windows!.findIndex(
            (one, index) => one.prefix === prefix && isTile(index, place),
        );
        const key = tile < 0 ? undefined : keyFor(tile, place);
        // One tile has one name, without needless zeros.
        return key !== undefined && idOf(key) === id ? key : undefined;
    }

    const board = cells.flatMap(({ id, kind, center: { x, y } }) => {
        const key = keyOf(id);
        if (key === undefined || placeOf(key)[0].kind !== kind) {
            return [];
        }
        const center = centerOf(key);
        return Math.hypot(center.x - x, center.y - y) <= SAME_PLACE ? [key] : [];
    });
    if (board.length !== cells.length) {
        return null;
    }

    return {
        board,
        keyOf,
        idOf,
        kindOf: (key) => placeOf(key)[0].kind,
        centerOf,
        outlineOf,
        neighborsOf(key): number[] {
            const [, place, index] = placeOf(key);
            return (beyond[index] ?? []).flatMap((choices) => {
                const [tile, step] =
                    choices.find(([other, away]) => isTile(other, add(place, away))) ?? [];
                return tile === undefined || !step ? [] : [keyFor(tile, add(place, step))];
            });
        },
        at,
        keysIn,
    };
}
