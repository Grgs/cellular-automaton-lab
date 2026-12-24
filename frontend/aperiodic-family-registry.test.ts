import { beforeEach, describe, expect, it } from "vitest";

import { installFrontendGlobals } from "./test-helpers/bootstrap.js";

describe("aperiodic-family-registry", () => {
    beforeEach(() => {
        installFrontendGlobals();
    });

    it("builds a bootstrapped lookup keyed by tiling family", async () => {
        const {
            describeTilingEvidence,
            getAperiodicFamilyMetadata,
            isExperimentalAperiodicFamily,
            listAperiodicFamilyMetadata,
        } = await import("./aperiodic-family-registry.js");

        expect(listAperiodicFamilyMetadata().length).toBeGreaterThan(0);
        expect(getAperiodicFamilyMetadata("penrose-p3-rhombs")?.label).toBe("Penrose P3 Rhombs");
        expect(getAperiodicFamilyMetadata("dodecagonal-square-triangle")?.label).toBe(
            "Schlottmann Square-Triangle",
        );
        expect(
            getAperiodicFamilyMetadata("dodecagonal-square-triangle")?.promotion_blocker,
        ).toBeFalsy();
        expect(isExperimentalAperiodicFamily("dodecagonal-square-triangle")).toBe(false);
        expect(isExperimentalAperiodicFamily("pinwheel-2-1")).toBe(false);
        expect(isExperimentalAperiodicFamily("pinwheel")).toBe(false);
        expect(isExperimentalAperiodicFamily("penrose-p3-rhombs")).toBe(false);
        expect(describeTilingEvidence("shield")).toMatch(/^Grown by its published substitution/);
        expect(describeTilingEvidence("pinwheel")).toContain("exact arithmetic");
        expect(describeTilingEvidence("penrose-p3-rhombs")).toContain("projection method");
        expect(describeTilingEvidence("square")).toMatch(/^A repeating tiling/);
        expect(describeTilingEvidence("hyperbolic-7-3", "hyperbolic")).toMatch(/^Built ring by/);
        expect(describeTilingEvidence("penrose-p3-rhombs")).not.toContain("Experimental");
    });

    it("surfaces the warning status path for an experimental family", async () => {
        // No shipped family is experimental right now; keep the warning path
        // covered with a synthetic bootstrapped definition.
        window.APP_APERIODIC_FAMILIES = [
            ...(window.APP_APERIODIC_FAMILIES ?? []),
            {
                tiling_family: "fixture-experimental",
                label: "Fixture Experimental",
                experimental: true,
                implementation_status: "canonical_patch",
                promotion_blocker: "Experimental until the fixture review passes.",
                public_cell_kinds: ["fixture-cell"],
            },
        ];
        const { describeTilingEvidence, isExperimentalAperiodicFamily } =
            await import("./aperiodic-family-registry.js");

        expect(isExperimentalAperiodicFamily("fixture-experimental")).toBe(true);
        expect(describeTilingEvidence("fixture-experimental")).toMatch(
            /projection method.*Experimental until it passes a visual review/,
        );
    });
});
