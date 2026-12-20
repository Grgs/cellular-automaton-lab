import { describe, expect, it } from "vitest";

import {
    hashForBoard,
    hashForEditor,
    hashForGallery,
    hashForLab,
    readFocusFromHash,
    resolveShellRoute,
} from "./compare-route.js";

describe("resolveShellRoute", () => {
    it.each([
        ["", "wall"],
        ["#", "wall"],
        ["#run=v1.abc", "wall"],
        ["#/compareX", "wall"],
        ["#/compare", "wall"],
        ["#/compare&run=v1.abc", "wall"],
        // The older name for the wall wins over a shared board.
        ["#/compare&share=v1.abc", "wall"],
        ["#/lab", "lab"],
        ["#/lab&run=v1.abc", "lab"],
        ["#/lab&focus=square", "lab"],
        ["#/compare&focus=square", "lab"],
        ["#share=v1.abc", "lab"],
        ["#/editor", "editor"],
        ["#/editor&share=v1.abc", "editor"],
    ])("resolves %s to %s", (hash, route) => {
        expect(resolveShellRoute(hash)).toBe(route);
    });
});

describe("addresses", () => {
    it("names the enlarged board, and only that one", () => {
        expect(hashForBoard("", "square")).toBe("#/lab&focus=square");
        expect(hashForBoard("#/compare&focus=hex", "square")).toBe("#/lab&focus=square");
        expect(hashForBoard("#/lab&focus=hex&share=v1.abc", "square")).toBe(
            "#/lab&focus=square&share=v1.abc",
        );
        expect(hashForBoard("#run=v1.abc", "a/b")).toBe("#/lab&focus=a%2Fb&run=v1.abc");
    });

    it("leaves the Lab for the whole wall, and the shared board with it", () => {
        expect(hashForGallery("#/lab&focus=square&share=v1.abc")).toBe("");
        expect(hashForGallery("#/lab&focus=square&run=v1.abc")).toBe("#run=v1.abc");
        expect(hashForGallery("#/compare&focus=square")).toBe("#/compare");
        expect(hashForGallery("#/editor&share=v1.abc")).toBe("");
    });

    it("switches route while keeping the other slots", () => {
        expect(hashForLab("#/editor&share=v1.abc")).toBe("#/lab&share=v1.abc");
        expect(hashForLab("#/compare")).toBe("#/lab");
        expect(hashForEditor("#/lab&share=v1.abc")).toBe("#/editor&share=v1.abc");
    });

    it("reads the focused geometry, or null when absent", () => {
        expect(readFocusFromHash("#/lab&focus=penrose-p3-rhombs")).toBe("penrose-p3-rhombs");
        expect(readFocusFromHash("#/lab&focus=a%2Fb")).toBe("a/b");
        expect(readFocusFromHash("#/lab")).toBeNull();
        expect(readFocusFromHash("")).toBeNull();
    });
});
