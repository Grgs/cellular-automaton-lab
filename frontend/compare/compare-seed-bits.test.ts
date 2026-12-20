import { describe, expect, it } from "vitest";

import {
    countLiveBits,
    normalizeSeedBits,
    reconstructSeedBits,
    seedFit,
} from "./compare-seed-bits.js";

describe("compare seed bits", () => {
    it("ignores separators and counts live cells in any state", () => {
        expect(normalizeSeedBits("011 0x1")).toBe("01101");
        expect(normalizeSeedBits("012, 3")).toBe("0123");
        expect(countLiveBits("01302")).toBe(3);
        expect(countLiveBits("")).toBe(0);
    });

    it("tells how much of a seed a board has room for", () => {
        expect(seedFit("0102", 4)).toBe("all");
        expect(seedFit("0102", 3)).toBe("part");
        expect(seedFit("0002", 3)).toBe("none");
        expect(seedFit("0000", 3)).toBe("all");
    });

    it("pulls cells back to the shortest seed that reproduces them", () => {
        const order = ["a", "b", "c", "d"];
        expect(reconstructSeedBits(order, { c: 2, a: 1, elsewhere: 1 })).toBe("102");
        expect(reconstructSeedBits(order, {})).toBe("0");
    });
});
