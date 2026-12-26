import { beforeEach, describe, expect, it, vi } from "vitest";

import { installFrontendGlobals } from "./test-helpers/bootstrap.js";

function patternText(tiling_family: string, cells_by_id: Record<string, number>): string {
    return JSON.stringify({
        format: "cellular-automaton-lab-pattern",
        version: 5,
        topology_spec: { tiling_family, adjacency_mode: "edge", width: 4, height: 6 },
        rule: "life-b2-s23",
        cells_by_id,
    });
}

describe("merged tilings", () => {
    beforeEach(() => {
        installFrontendGlobals();
        vi.resetModules();
    });

    it("are gone from the catalog, and the tilings they merged into are in it", async () => {
        const { getTopologyDefinition } = await import("./topology-catalog.js");
        expect(getTopologyDefinition("snub-square-dual")).toBeNull();
        expect(getTopologyDefinition("deltoidal-hexagonal")).toBeNull();
        expect(getTopologyDefinition("cairo-pentagonal")).not.toBeNull();
        expect(getTopologyDefinition("deltoidal-trihexagonal")).not.toBeNull();
    });

    it("open in a run link as the kept tiling, once", async () => {
        const { validateRunConfig } = await import("./compare/compare-run-link.js");
        const config = validateRunConfig({
            seed: "101",
            rule: "conway",
            traversal: "bfs",
            grid_size: 8,
            geometries: ["snub-square-dual", "square", "cairo-pentagonal", "deltoidal-hexagonal"],
            board_sizes: {
                "cairo-pentagonal": { width: 9, height: 9 },
                "snub-square-dual": { width: 4, height: 6 },
                "deltoidal-hexagonal": { width: 4, height: 6 },
            },
        });
        expect(config.geometries).toEqual(["cairo-pentagonal", "square", "deltoidal-trihexagonal"]);
        expect(config.board_sizes).toEqual({
            "cairo-pentagonal": { width: 9, height: 9 },
            "deltoidal-trihexagonal": { width: 5, height: 7 },
        });
    });

    it("keep a pattern's cells in place", async () => {
        const { parsePatternText } = await import("./parsers/pattern.js");
        const pattern = parsePatternText(
            patternText("snub-square-dual", { "p:s0:0:0": 1, "p:s4:2:3": 1, "p:s7:2:3": 2 }),
        );
        expect(pattern.topologySpec.tiling_family).toBe("cairo-pentagonal");
        expect([pattern.width, pattern.height]).toEqual([5, 14]);
        expect(pattern.cellsById).toEqual({ "p:c:0:1": 1, "p:b:3:8": 1, "p:a:2:9": 2 });

        const kites = parsePatternText(patternText("deltoidal-hexagonal", { "k:k0:1:1": 1 }));
        expect(kites.topologySpec.tiling_family).toBe("deltoidal-trihexagonal");
        expect(kites.cellsById).toEqual({ "k:s10:2:1": 1 });
    });

    it("open Penrose P1 under its two former ids, at its usual size", async () => {
        const { validateRunConfig } = await import("./compare/compare-run-link.js");
        const { describeTopologySpec } = await import("./topology-catalog.js");
        const former = ["penrose-p1-pentagon-diamond", "penrose-p1-pentagon-boat-star"];
        const config = validateRunConfig({
            seed: "101",
            rule: "conway",
            traversal: "bfs",
            grid_size: 8,
            geometries: ["square", ...former],
            board_sizes: Object.fromEntries(
                former.map((name) => [name, { width: 8, height: 8, patch_depth: 6 }]),
            ),
        });
        expect(config.geometries).toEqual(["square", "penrose-p1"]);
        expect(config.board_sizes).toEqual({});
        expect(
            describeTopologySpec({
                tiling_family: "penrose-p1-pentagon-boat-star",
                patch_depth: 2,
            }),
        ).toMatchObject({
            tiling_family: "penrose-p1",
            adjacency_mode: "edge",
            sizing_mode: "patch_depth",
        });
    });

    it("keep Taylor-Socolar drawings that name cells by their former hand", async () => {
        const { parsePatternText } = await import("./parsers/pattern.js");
        const taylor = (cells: Record<string, number>): Record<string, number> =>
            parsePatternText(patternText("taylor-socolar", cells)).cellsById;
        // Pairs from the generator before and after.
        expect(
            taylor({
                "taylor:chirality-left:orientation-0:p1000000:0:0:0:p1000000:0": 1,
                "taylor:chirality-left:orientation-120:n500000:n866025:p16500000:p866025:n500000:p23382686": 2,
                "taylor:chirality-left:orientation-240:n500000:p866025:n25500000:n866025:n500000:p866025": 1,
                "taylor:chirality-left:orientation-300:p500000:p866025:p9000000:n866025:p500000:n8660254": 1,
                "taylor:chirality-right:orientation-180:n1000000:0:n6000000:0:n1000000:p25980762": 1,
            }),
        ).toEqual({
            "taylor:0:0:0": 1,
            "taylor:2:3:27": 2,
            "taylor:4:-26:1": 1,
            "taylor:5:14:-10": 1,
            "taylor:3:-21:30": 1,
        });
        expect(taylor({ "taylor:5:14:-10": 1, other: 1 })).toEqual({
            "taylor:5:14:-10": 1,
            other: 1,
        });
    });

    it("leave other tilings' patterns alone", async () => {
        const { parsePatternText } = await import("./parsers/pattern.js");
        const pattern = parsePatternText(patternText("cairo-pentagonal", { "p:c:0:1": 1 }));
        expect([pattern.width, pattern.height]).toEqual([4, 6]);
        expect(pattern.cellsById).toEqual({ "p:c:0:1": 1 });
    });

    it("are found by their old names", async () => {
        const { matchesTilingSearch } = await import("./compare/compare-tiling-options.js");
        const cairo = {
            label: "Cairo Pentagonal",
            family: "mixed",
            group: "Periodic Mixed",
            searchWords: [],
        };
        expect(matchesTilingSearch("snub square dual", "cairo-pentagonal", cairo)).toBe(true);
        expect(matchesTilingSearch("deltoidal hex", "cairo-pentagonal", cairo)).toBe(false);
    });
});
