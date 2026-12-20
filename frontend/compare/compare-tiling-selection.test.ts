import { describe, expect, it } from "vitest";

import type { CompareTilingOption } from "./compare-tiling-options.js";
import {
    createCompareTilingSelection,
    describeSelection,
    matchingPreset,
    selectionForPreset,
} from "./compare-tiling-selection.js";

function tiling(geometry: string, family: string): CompareTilingOption {
    return {
        geometry,
        tilingFamily: geometry,
        adjacencyMode: "edge",
        previewKey: geometry,
        label: geometry,
        family,
        group: family,
        order: 0,
        renderKind: "polygon",
        sizingMode: "grid",
    };
}

const TILINGS = [
    tiling("square", "regular"),
    tiling("hex", "regular"),
    tiling("cairo", "mixed"),
    tiling("trellis", "periodic"),
    tiling("rhomb", "aperiodic"),
];

describe("compare tiling selection", () => {
    it("caps the initial and replaced selections and reports what did not fit", () => {
        const selection = createCompareTilingSelection(["square", "hex", "cairo"], () => 2);
        expect(selection.geometries()).toEqual(["square", "hex"]);
        expect(selection.atCapacity()).toBe(true);

        expect(selection.replaceAll(["rhomb", "cairo", "rhomb", "hex"])).toBe(1);
        expect(selection.geometries()).toEqual(["rhomb", "cairo"]);
    });

    it("reads capacity live, without dropping boards when it shrinks", () => {
        let capacity = 3;
        const selection = createCompareTilingSelection(["square", "hex", "cairo"], () => capacity);
        capacity = 2;

        expect(selection.size).toBe(3);
        expect(selection.atCapacity()).toBe(true);
        selection.remove("hex");
        selection.remove("cairo");
        expect(selection.atCapacity()).toBe(false);
    });

    it("swaps a tiling in place", () => {
        const selection = createCompareTilingSelection(["square", "hex", "cairo"], () => 6);
        selection.swap("hex", "rhomb");
        expect(selection.geometries()).toEqual(["square", "rhomb", "cairo"]);
    });

    it("prunes to the allowed tilings and refills only when asked", () => {
        const allowed = TILINGS.filter((option) => option.family === "regular");
        const selection = createCompareTilingSelection(["cairo", "square"], () => 1);
        selection.add("square");

        expect(selection.prune(allowed)).toBe(true);
        expect(selection.geometries()).toEqual(["square"]);
        expect(selection.prune(allowed)).toBe(false);

        selection.remove("square");
        expect(selection.prune(allowed)).toBe(false);
        expect(selection.size).toBe(0);
        expect(selection.prune(allowed, { fillIfEmpty: true })).toBe(true);
        expect(selection.geometries()).toEqual(["square"]);
    });

    it("files periodic tilings under the Mixed preset", () => {
        expect([...selectionForPreset("mixed", TILINGS)]).toEqual(["cairo", "trellis"]);
        expect(selectionForPreset("none", TILINGS).size).toBe(0);
        expect(selectionForPreset("all", TILINGS).size).toBe(TILINGS.length);
    });

    it("recognises the preset that matches the selection exactly", () => {
        const selection = createCompareTilingSelection(["trellis", "cairo"], () => 6);
        expect(matchingPreset(selection, TILINGS)).toBe("mixed");
        selection.add("rhomb");
        expect(matchingPreset(selection, TILINGS)).toBeNull();
    });

    it("summarises the selection by family", () => {
        const selection = createCompareTilingSelection(["square", "trellis", "rhomb"], () => 6);
        expect(describeSelection(selection, TILINGS, 5)).toBe(
            "3 / 5 selected · Regular 1 · Mixed 1 · Aperiodic 1",
        );
    });
});
