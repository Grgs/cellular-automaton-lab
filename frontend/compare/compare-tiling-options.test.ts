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
        const numbers = found("2-uniform")
            .filter((label) => !label.endsWith(" Dual"))
            .map((label) => Number(/^#(\d+) \(/.exec(label)?.[1]));
        expect(numbers.sort((left, right) => left - right)).toEqual(
            Array.from({ length: 20 }, (_, index) => index + 1),
        );
    });

    it("finds a 2-uniform tiling's dual beside it", () => {
        expect(found("2-uniform #8")).toEqual(["#8 (3.4.6.4; 3³.4²)", "#8 Dual"]);
        expect(found("2-uniform").filter((label) => label.endsWith(" Dual"))).toHaveLength(5);
    });

    it("finds the 3-uniform tilings by either name", () => {
        expect(found("3-uniform")).toHaveLength(9);
        expect(found("3-uniform")).toEqual(found("3u #"));
        expect(found("3-uniform #22")).toEqual(["3u #22 (3.4.6.4; 3.4².6; 4⁴)"]);
    });

    it("finds one by its number, with or without the full name", () => {
        expect(found("#15")).toEqual(["#15 (3⁶; 3³.4²)"]);
        expect(found(" 2-Uniform #15 ")).toEqual(["#15 (3⁶; 3³.4²)"]);
    });

    it("finds the hyperbolic tilings by group, name, or numbers", () => {
        expect(found("hyperbolic")).toHaveLength(5);
        expect(found("5,4")).toEqual(["Pentagons {5,4}"]);
        expect(found("heptagons")).toEqual(["Heptagons {7,3}"]);
    });

    it("finds corners typed with a caret", () => {
        expect(found("3^6; 3^3.4^2")).toEqual(found("3⁶; 3³.4²"));
        expect(found("3^6; 3^3.4^2")).toHaveLength(2);
    });
});
