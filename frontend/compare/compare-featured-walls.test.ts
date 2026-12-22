import { describe, expect, it } from "vitest";

import { FEATURED_WALLS, featuredWallFor } from "./compare-featured-walls.js";
import { FEATURED_COMPARE_DEMO, FEATURED_COMPARE_DEMO_SPEED } from "./compare-options.js";

describe("featured walls", () => {
    it("lands on the first featured wall, at its speed", () => {
        expect(FEATURED_WALLS[0]?.config).toEqual(FEATURED_COMPARE_DEMO);
        expect(FEATURED_WALLS[0]?.speed).toBe(FEATURED_COMPARE_DEMO_SPEED);
        expect(featuredWallFor(FEATURED_COMPARE_DEMO)).toBe(FEATURED_WALLS[0]);
    });

    it("has a distinct setup for every wall", () => {
        for (const wall of FEATURED_WALLS) {
            expect(featuredWallFor(wall.config)).toBe(wall);
        }
    });

    it("ignores the seed field under a named shape, but nothing else", () => {
        const wall = FEATURED_WALLS[1]!;
        expect(featuredWallFor({ ...wall.config, seed: "101" })).toBe(wall);
        expect(featuredWallFor({ ...wall.config, rule: "conway" })).toBeNull();
        expect(featuredWallFor({ ...wall.config, grid_size: 20 })).toBeNull();
        expect(
            featuredWallFor({ ...wall.config, geometries: [...wall.config.geometries].reverse() }),
        ).toBeNull();
        expect(
            featuredWallFor({ ...wall.config, board_sizes: { spectre: { width: 9, height: 9 } } }),
        ).toBeNull();
    });
});
