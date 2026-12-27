import { describe, expect, it } from "vitest";

import ammannA2Splits from "../test-fixtures/ammann-a2-splits.json";
import ammannBeenkerSplits from "../test-fixtures/ammann-beenker-splits.json";
import binaryRhombsSplits from "../test-fixtures/binary-rhombs-splits.json";
import pinwheelSplits from "../test-fixtures/pinwheel-splits.json";
import type { PointPayload, TilingSplits, TopologyPreview } from "../types/domain.js";
import { stepperFor } from "./wall-engine.js";
import { createTiledPlane, planeCells } from "./wall-plane.js";
import { createSplitTiles } from "./wall-splits.js";

const splits = ammannBeenkerSplits as unknown as TilingSplits;
const anywhere = createSplitTiles({ cells: [], splits })!;
const cells = anywhere.keysIn({ x: -6, y: -6, width: 12, height: 12 }).map((key) => ({
    id: anywhere.idOf(key),
    kind: anywhere.kindOf(key),
    center: anywhere.centerOf(key),
})) as TopologyPreview["cells"];
const tiles = createSplitTiles({ cells, splits })!;
const plane = createTiledPlane({}, tiles);
// Its places are whole steps, and it turns a little each time that it grows.
const stepped = createSplitTiles({
    cells: [],
    splits: binaryRhombsSplits as unknown as TilingSplits,
})!;
// Its tiles are L-shaped, and their corners often lie on the sides of others.
const bent = createSplitTiles({
    cells: [],
    splits: ammannA2Splits as unknown as TilingSplits,
})!;
// Its tiles lie in ever more directions, so each piece says how it is turned.
const turning = createSplitTiles({
    cells: [],
    splits: pinwheelSplits as unknown as TilingSplits,
})!;

// Some of these look at every tile in a large view, which takes seconds on a slow machine.
describe("tiles from splitting larger ones", { timeout: 30_000 }, () => {
    it("names tiles as Python does", () => {
        // Two of the board's tiles, one of each shape.
        expect(cells.map(({ id }) => id)).toEqual(
            expect.arrayContaining(["abr:0:0:0", "abs:-1.707107:-1.707107:-0.707107:-0.707107"]),
        );
        for (const [index, { id }] of cells.entries()) {
            expect(plane.keyOf(id)).toBe(plane.keyOn(index));
        }
        // The board's own name stays, though a zero in it may have a sign.
        const at = cells.findIndex(({ id }) => id.startsWith("abs:0.0:"));
        const signed = cells[at]!.id.replace("abs:0.0:", "abs:-0.0:");
        const board = cells.map((cell, index) => (index === at ? { ...cell, id: signed } : cell));
        const renamed = createSplitTiles({ cells: board, splits })!;
        expect(renamed.idOf(renamed.board[at]!)).toBe(signed);
        expect(renamed.keyOf(cells[at]!.id)).toBe(renamed.keyOf(signed));
    });

    it("reads the name of any tile, and of nothing else", () => {
        const found = tiles.keysIn({ x: -70_000, y: 41_000, width: 6, height: 6 });
        const rhomb = found.find((key) => tiles.kindOf(key) === "rhomb")!;
        const square = found.find((key) => tiles.kindOf(key) === "square")!;
        for (const key of [rhomb, square]) {
            expect(plane.keyOf(plane.idOf(key))).toBe(key);
            expect(plane.indexOf(key)).toBeUndefined();
        }
        const [, turn, x = "", y] = plane.idOf(rhomb).split(":");
        const [, left, top, ...end] = plane.idOf(square).split(":");
        // Rounded another way, it is still the same tile.
        expect(plane.keyOf(`abr:${turn}:n${Number(x.slice(1)) + 1}:${y}`)).toBe(rhomb);
        for (const other of [
            `abr:${turn}:n${Number(x.slice(1)) + 9000}:${y}`,
            `abr:${Number(turn) + 360}:${x}:${y}`,
            `abr:${turn}:${x}`,
            `abr:${turn}:${x}:${y}:0`,
            `abr:${turn}:-1.5:2.5`,
            "abr:0:p9000000000000:0",
            `abs:${left}:${top}`,
            `abs:${end.join(":")}:${left}:${top}`,
            `abs:${left}:${top}:${left}:${top}`,
            `other:${turn}:${x}:${y}`,
            "abs:",
            "c:1:2",
            "",
        ]) {
            expect(plane.keyOf(other), other).toBeUndefined();
        }
    });

    it("names tiles by their exact steps where places are steps", () => {
        // The start tiles are there however often they have been split.
        for (const id of ["binary-rhombs-wide:0:0:0:0:-1", "binary-rhombs-wide:8:0:-1:0:0"]) {
            expect(stepped.idOf(stepped.keyOf(id)!)).toBe(id);
        }
        const far = stepped.at(-70_000, 41_000);
        const id = stepped.idOf(far);
        expect(id).toMatch(/^binary-rhombs-(thin|wide):[02468](:-?\d+){4}$/);
        expect(stepped.keyOf(id)).toBe(far);
        const [kind, turn, ...steps] = id.split(":");
        const [first, ...others] = steps;
        for (const other of [
            [kind, turn, Number(first) + 1, ...others],
            [kind, Number(turn) + 10, ...steps],
            [kind, turn, ...others],
            [kind, turn, ...steps, 0],
            [kind, turn, `${first}.0`, ...others],
            [kind, turn, first!.replace(/\d/, "0$&"), ...others],
            [kind, turn, "1e3", ...others],
            [kind, turn, "9".repeat(400), ...others],
        ]) {
            expect(stepped.keyOf(other.join(":")), other.join(":")).toBeUndefined();
        }
    });

    it("lays the tiling where the tiles around the middle are moved to", () => {
        const rhombs = binaryRhombsSplits as unknown as TilingSplits;
        const move = [3, -2, 5, 1];
        const grown = (rhombs.growth as number[][])
            .map((steps, at) => steps.map((step) => step * move[at]!))
            .reduce((one, other) => one.map((value, at) => value + other[at]!));
        const moved = createSplitTiles({
            cells: [],
            splits: {
                ...rhombs,
                start: rhombs.start.map(([tile, ...place]) => [
                    tile,
                    ...place.map((value, at) => value + move[at]!),
                ]),
                shift: move.map((value, at) => value - grown[at]!),
            },
        })!;
        for (const [x, y] of [
            [0.1, 0.2],
            [-70_000, 41_000],
        ] as const) {
            const key = stepped.at(x, y);
            const [kind, turn, ...steps] = stepped.idOf(key).split(":");
            const id = [kind, turn, ...steps.map((step, at) => Number(step) + move[at]!)].join(":");
            expect(moved.idOf(moved.keyOf(id)!)).toBe(id);
            expect(moved.neighborsOf(moved.keyOf(id)!)).toHaveLength(4);
        }
    });

    it.each([
        ["Ammann-Beenker", tiles],
        ["Binary Rhombs", stepped],
    ])("has one tile on every side and at every point of %s, however far out", (_, tiles) => {
        for (const [x, y] of [
            [-6, -6],
            [-120, 1],
            [250_000, -300_000],
        ] as const) {
            const keys = tiles.keysIn({ x, y, width: 12, height: 12 });
            expect(keys.length).toBeGreaterThan(100);
            expect(new Set(keys).size).toBe(keys.length);
            for (const key of keys) {
                const around = tiles.neighborsOf(key);
                expect(new Set(around).size).toBe(4);
                for (const neighbor of around) {
                    expect(tiles.neighborsOf(neighbor)).toContain(key);
                }
                const center = tiles.centerOf(key);
                expect(tiles.at(center.x, center.y)).toBe(key);
            }
        }
    });

    it("finds the tiles along every side of a tile that bends inward", () => {
        for (const [x, y] of [
            [-6, -6],
            [250_000, -300_000],
        ] as const) {
            const keys = bent.keysIn({ x, y, width: 24, height: 24 });
            expect(keys.length).toBeGreaterThan(80);
            let mostOnOneSide = 0;
            for (const key of keys) {
                const center = bent.centerOf(key);
                expect(bent.at(center.x, center.y)).toBe(key);
                expect(bent.keyOf(bent.idOf(key))).toBe(key);
                const outline = bent.outlineOf(key);
                const beside = new Set<number>();
                for (const [side, from] of outline.entries()) {
                    const onSide = new Set<number>();
                    const to = outline[(side + 1) % outline.length]!;
                    // Outlines go round so that the outside is on this side of every side.
                    const out = {
                        x: Math.sign(to.y - from.y) * 0.01,
                        y: -Math.sign(to.x - from.x) * 0.01,
                    };
                    for (let part = 0.01; part < 1; part += 0.02) {
                        const on = {
                            x: from.x + (to.x - from.x) * part,
                            y: from.y + (to.y - from.y) * part,
                        };
                        expect(bent.at(on.x - out.x, on.y - out.y)).toBe(key);
                        onSide.add(bent.at(on.x + out.x, on.y + out.y));
                    }
                    onSide.forEach((neighbor) => beside.add(neighbor));
                    mostOnOneSide = Math.max(mostOnOneSide, onSide.size);
                }
                expect(new Set(bent.neighborsOf(key))).toEqual(beside);
            }
            expect(mostOnOneSide).toBeGreaterThan(1);
        }
    });

    it("turns tiles in ever more directions, and leaves no gaps between them", () => {
        const directions = new Set<number>();
        for (const [x, y] of [
            [-20, -20],
            [250_000, -300_000],
        ] as const) {
            const keys = turning.keysIn({ x, y, width: 40, height: 40 });
            // Each tile has an area of 1, so about as many fit as the view is large.
            expect(Math.abs(keys.length - 1600)).toBeLessThan(40);
            expect(new Set(keys).size).toBe(keys.length);
            for (const key of keys) {
                const [sharp, right, wide] = turning.outlineOf(key) as [
                    PointPayload,
                    PointPayload,
                    PointPayload,
                ];
                const [along, up] = [right, wide].map((to, side) => {
                    const from = [sharp, right][side]!;
                    return { x: to.x - from.x, y: to.y - from.y };
                }) as [PointPayload, PointPayload];
                expect(Math.hypot(along.x, along.y)).toBeCloseTo(2, 6);
                expect(Math.hypot(up.x, up.y)).toBeCloseTo(1, 6);
                const hand = along.x * up.y - along.y * up.x;
                expect(Math.abs(hand)).toBeCloseTo(2, 6);
                directions.add(Math.round(Math.atan2(along.y, along.x) * 1000));

                const id = turning.idOf(key);
                expect(id).toMatch(hand > 0 ? /^pinwheel:left:/ : /^pinwheel:right:/);
                expect(turning.keyOf(id)).toBe(key);
                const center = turning.centerOf(key);
                expect(turning.at(center.x, center.y)).toBe(key);
                const around = turning.neighborsOf(key);
                expect([3, 4]).toContain(around.length);
                for (const neighbor of around) {
                    expect(turning.neighborsOf(neighbor)).toContain(key);
                }
            }
        }
        expect(directions.size).toBeGreaterThan(24);
    });

    it("counts the tiles that touch at a corner on a side", () => {
        const [sides, corners] = [false, true].map((cornersToo) =>
            createTiledPlane(cornersToo ? { corner_neighbors: true } : {}, bent),
        );
        for (const key of bent.keysIn({ x: -900, y: 1200, width: 24, height: 24 })) {
            const outline = bent.outlineOf(key);
            const touching = new Set<number>();
            // Look all around the points of the outline, close by.
            for (const [side, from] of outline.entries()) {
                const to = outline[(side + 1) % outline.length]!;
                const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 0.02);
                for (let step = 0; step < steps; step += 1) {
                    const x = from.x + ((to.x - from.x) * step) / steps;
                    const y = from.y + ((to.y - from.y) * step) / steps;
                    for (const [dx, dy] of [
                        [0.03, 0.03],
                        [0.03, -0.03],
                        [-0.03, 0.03],
                        [-0.03, -0.03],
                    ] as const) {
                        touching.add(bent.at(x + dx, y + dy));
                    }
                }
            }
            touching.delete(key);
            expect(new Set(corners!.neighborsOf(key))).toEqual(touching);
            expect([...touching]).toEqual(expect.arrayContaining([...sides!.neighborsOf(key)]));
        }
    });

    it("has no tiles past the largest ones", () => {
        expect(tiles.at(1e12, 0)).toBe(-1);
        expect(tiles.keysIn({ x: 1e12, y: 0, width: 9, height: 9 })).toEqual([]);
        expect(() => tiles.kindOf(-1)).toThrow(RangeError);
    });

    it("has nothing to say about a board that is not a part of the tiling", () => {
        const [first, ...others] = cells;
        const moved = { ...first!, center: { x: first!.center.x + 0.01, y: first!.center.y } };
        expect(createSplitTiles({ cells: [moved, ...others], splits })).toBeNull();
        const renamed = { ...first!, kind: "other" };
        expect(createSplitTiles({ cells: [renamed, ...others], splits })).toBeNull();
        expect(createSplitTiles({ cells })).toBeNull();
    });

    it("runs a wave outward from anywhere", () => {
        const wave = stepperFor("penrose-greenberg-hastings")!;
        const start = tiles.at(-900, 1200);
        const next = plane.step(planeCells([[start, 1]]), wave)!;
        const lit = [...next.keys].filter((_, at) => next.states[at] === 1);
        expect(lit.sort()).toEqual([...plane.neighborsOf(start)].sort());
    });
});
