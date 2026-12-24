import { describe, expect, it } from "vitest";

import { createCompareExplainer } from "./compare-explainer.js";

type State = Parameters<ReturnType<typeof createCompareExplainer>["update"]>[0];

function explain(geometry: string, family: string): string {
    const explainer = createCompareExplainer({
        tilings: [{ geometry, tilingFamily: geometry, family, label: geometry }] as never,
    });
    explainer.update({
        inspectedGeometry: geometry,
        filmstrip: { tilings: [{ geometry, label: geometry }] },
        frameIndex: 0,
        cells: {},
    } as unknown as State);
    return explainer.element.textContent ?? "";
}

describe("compare explainer", () => {
    it("explains the rim of a hyperbolic board only", () => {
        expect(explain("hyperbolic-7-3", "hyperbolic")).toContain("stops at the rim");
        expect(explain("square", "regular")).not.toContain("rim");
    });

    it("says which hyperbolic boards need corner neighbors to stay busy", () => {
        for (const geometry of ["hyperbolic-5-4", "hyperbolic-4-5", "hyperbolic-3-7"]) {
            expect(explain(geometry, "hyperbolic")).toContain("Touching at a corner too");
        }
        expect(explain("hyperbolic-8-3", "hyperbolic")).not.toContain("Touching at a corner too");
    });
});
