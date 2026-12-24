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
        searchWords: [],
    };
}

const TILINGS = [
    tiling("square", "regular"),
    tiling("hex", "regular"),
    tiling("cairo", "mixed"),
    tiling("trellis", "periodic"),
    tiling("rhomb", "aperiodic"),
];

const upTo = (capacity: number) => (_geometry: string, others: readonly string[]) =>
    others.length < capacity ? null : "full";

describe("compare tiling selection", () => {
    it("caps the initial and replaced selections and reports what did not fit", () => {
        const selection = createCompareTilingSelection(["square", "hex", "cairo"], upTo(2));
        expect(selection.geometries()).toEqual(["square", "hex"]);
        expect(selection.whyDoesNotFit("cairo")).toBe("full");

        expect(selection.replaceAll(["rhomb", "cairo", "rhomb", "hex"])).toBe(1);
        expect(selection.geometries()).toEqual(["rhomb", "cairo"]);
    });

    it("skips a tiling that does not fit and keeps later ones that do", () => {
        const selection = createCompareTilingSelection([], (geometry) =>
            geometry === "hex" ? "too large" : null,
        );
        expect(selection.replaceAll(["square", "hex", "cairo"])).toBe(1);
        expect(selection.geometries()).toEqual(["square", "cairo"]);
    });

    it("reads capacity live, without dropping boards when it shrinks", () => {
        let capacity = 3;
        const selection = createCompareTilingSelection(
            ["square", "hex", "cairo"],
            (geometry, others) => upTo(capacity)(geometry, others),
        );
        capacity = 2;

        expect(selection.size).toBe(3);
        expect(selection.whyDoesNotFit("rhomb")).toBe("full");
        selection.restore(["cairo", "hex", "square"]);
        expect(selection.geometries()).toEqual(["cairo", "hex", "square"]);
        selection.remove("hex");
        expect(selection.whyDoesNotFit("rhomb")).toBe("full");
        // Taking another tiling's place frees its room.
        expect(selection.whyDoesNotFit("rhomb", "cairo")).toBeNull();
        selection.remove("cairo");
        expect(selection.whyDoesNotFit("rhomb")).toBeNull();
    });

    it("swaps a tiling in place", () => {
        const selection = createCompareTilingSelection(["square", "hex", "cairo"], () => null);
        selection.swap("hex", "rhomb");
        expect(selection.geometries()).toEqual(["square", "rhomb", "cairo"]);
    });

    it("prunes to the allowed tilings and refills only when asked", () => {
        const allowed = TILINGS.filter((option) => option.family === "regular");
        const selection = createCompareTilingSelection(["cairo", "square"], upTo(1));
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
        const selection = createCompareTilingSelection(["trellis", "cairo"], () => null);
        expect(matchingPreset(selection, TILINGS)).toBe("mixed");
        selection.add("rhomb");
        expect(matchingPreset(selection, TILINGS)).toBeNull();
    });

    it("summarises the selection by family", () => {
        const selection = createCompareTilingSelection(["square", "trellis", "rhomb"], () => null);
        expect(describeSelection(selection, TILINGS, 5)).toBe(
            "3 / 5 selected · Regular 1 · Mixed 1 · Aperiodic 1",
        );
    });
});
