import { describe, expect, it } from "vitest";

import {
    countLiveBits,
    normalizeSeedBits,
    projectSeedOntoFrameZero,
    reconstructSeedBits,
    toggleSeedBit,
} from "./compare-seed-bits.js";
import type { SeedFilmstripResult, TopologyFilmstrip } from "../types/domain.js";

function tiling(overrides: Partial<TopologyFilmstrip>): TopologyFilmstrip {
    return {
        geometry: "square",
        label: "Square",
        frames: [{ a: 1 }, { b: 1 }],
        seed_order: ["a", "b", "c"],
        ...overrides,
    } as TopologyFilmstrip;
}

function filmstrip(tilings: TopologyFilmstrip[]): SeedFilmstripResult {
    return { seed: "1", frame_count: 2, tilings } as SeedFilmstripResult;
}

describe("compare seed bits", () => {
    it("ignores separators and counts live bits", () => {
        expect(normalizeSeedBits("011 0x1")).toBe("01101");
        expect(countLiveBits("01101")).toBe(3);
        expect(countLiveBits("")).toBe(0);
    });

    it("toggles a bit, extending a short seed to reach it", () => {
        expect(toggleSeedBit("101", 1)).toBe("111");
        expect(toggleSeedBit("101", 2)).toBe("100");
        expect(toggleSeedBit("1", 3)).toBe("1001");
    });

    it("pulls cells back to the shortest seed that reproduces them", () => {
        const order = ["a", "b", "c", "d"];
        expect(reconstructSeedBits(order, { c: 2, a: 1, elsewhere: 1 })).toBe("101");
        expect(reconstructSeedBits(order, {})).toBe("0");
    });

    it("projects a seed onto generation 0 and leaves later frames alone", () => {
        const source = filmstrip([
            tiling({}),
            tiling({ geometry: "no-order", seed_order: [] }),
            tiling({ geometry: "no-frames", frames: [] }),
        ]);

        const projected = projectSeedOntoFrameZero(source, "0111");

        expect(projected.changed.map((entry) => entry.geometry)).toEqual(["square"]);
        expect(projected.filmstrip.tilings[0]?.frames).toEqual([{ b: 1, c: 1 }, { b: 1 }]);
        expect(projected.filmstrip.tilings.slice(1)).toEqual(source.tilings.slice(1));
        expect(source.tilings[0]?.frames[0]).toEqual({ a: 1 });
    });
});
