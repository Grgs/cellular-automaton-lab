import { afterEach, describe, expect, it, vi } from "vitest";

import { wallLimitMessage, wallSizeProblem, whyTilingDoesNotFit } from "./compare-capacity.js";
import { WALL_CELL_LIMIT } from "./compare-limits.js";

const cellsOf = (geometry: string): number =>
    ({ dense: 4000, small: 100, rest: WALL_CELL_LIMIT - 4000 })[geometry] ?? 0;

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("wall capacity", () => {
    it("counts cells, not boards", () => {
        const manySmall = Array.from({ length: 20 }, () => "small");
        expect(whyTilingDoesNotFit("dense", manySmall, cellsOf)).toBeNull();
        expect(whyTilingDoesNotFit("dense", ["rest"], cellsOf)).toBeNull();
        expect(whyTilingDoesNotFit("dense", ["rest", "small"], cellsOf)).toBe(
            "This tiling needs 4,000 cells, and the wall has room for 3,900. Remove a tiling or choose a smaller grid.",
        );
    });

    it("also caps the boards on a narrow screen", () => {
        const four = ["small", "small", "small", "small"];
        expect(whyTilingDoesNotFit("small", four, cellsOf)).toBeNull();
        vi.stubGlobal("innerWidth", 480);
        expect(whyTilingDoesNotFit("small", four.slice(1), cellsOf)).toBeNull();
        expect(whyTilingDoesNotFit("small", four, cellsOf)).toContain("up to 4 tilings");
        expect(wallLimitMessage()).toContain("4 tilings and 25,000 cells");
    });

    it("refuses a run past the limit, on any screen", () => {
        expect(wallSizeProblem(["rest", "dense"], cellsOf)).toBeNull();
        expect(wallSizeProblem(["rest", "dense", "small"], cellsOf)).toContain("25,100 cells");
        vi.stubGlobal("innerWidth", 480);
        // Boards already chosen on a wider screen still run.
        expect(wallSizeProblem(Array(6).fill("small"), cellsOf)).toBeNull();
    });
});
