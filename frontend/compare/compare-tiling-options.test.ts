import { describe, expect, it } from "vitest";

import bootstrapFixtureData from "../test-fixtures/bootstrap-data.json";
import type { AppBootstrapData } from "../types/domain.js";
import { comparisonTilingOptions, matchesTilingSearch } from "./compare-tiling-options.js";

const TILINGS = comparisonTilingOptions(bootstrapFixtureData as unknown as AppBootstrapData);

function found(query: string): string[] {
    return TILINGS.filter((tiling) =>
        matchesTilingSearch(query, tiling.label, tiling.geometry, tiling.family, tiling.group),
    ).map((tiling) => tiling.label);
}

describe("tiling search", () => {
    it("finds the twenty 2-uniform tilings, whose names are only their numbers", () => {
        const numbers = found("2-uniform").map((label) => Number(/^#(\d+) \(/.exec(label)?.[1]));
        expect(numbers.sort((left, right) => left - right)).toEqual(
            Array.from({ length: 20 }, (_, index) => index + 1),
        );
    });

    it("finds one by its number, with or without the full name", () => {
        expect(found("#15")).toEqual(["#15 (3⁶; 3³.4²)"]);
        expect(found(" 2-Uniform #15 ")).toEqual(["#15 (3⁶; 3³.4²)"]);
    });

    it("finds corners typed with a caret", () => {
        expect(found("3^6; 3^3.4^2")).toEqual(found("3⁶; 3³.4²"));
        expect(found("3^6; 3^3.4^2")).toHaveLength(2);
    });
});
