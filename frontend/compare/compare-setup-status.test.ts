import { describe, expect, it } from "vitest";

import { describeCompareSetup, type CompareSetupInputs } from "./compare-setup-status.js";

const IDLE: CompareSetupInputs["operation"] = {
    kind: null,
    status: "idle",
    error: null,
    executing: false,
    wallUpdateFailed: false,
};

function describeSetup(overrides: Partial<CompareSetupInputs> = {}) {
    return describeCompareSetup({
        problem: null,
        selectedCount: 3,
        hasWall: true,
        matchesWall: true,
        operation: IDLE,
        ...overrides,
    });
}

describe("compare setup status", () => {
    it("separates a wall that matches, one that is behind, and none at all", () => {
        expect(describeSetup()).toMatchObject({ runLabel: "Up to date", stateLabel: "Current" });
        expect(describeSetup({ matchesWall: false })).toMatchObject({
            canRun: true,
            stale: true,
            runLabel: "Update comparison",
            stateLabel: "Changes pending",
        });
        expect(describeSetup({ hasWall: false, matchesWall: false })).toMatchObject({
            stale: false,
            runLabel: "Run comparison",
            stateLabel: "Not run",
        });
    });

    it("asks for two tilings before running", () => {
        const setup = describeSetup({ hasWall: false, matchesWall: false, selectedCount: 1 });
        expect(setup.canRun).toBe(false);
        expect(setup.runTitle).toBe("Select at least two tilings to run a comparison");
    });

    it("reports a field problem ahead of a failed or queued run", () => {
        const setup = describeSetup({
            problem: "Grid size must be an integer from 4 to 32.",
            operation: { ...IDLE, kind: "filmstrip", status: "failed" },
        });
        expect(setup).toMatchObject({
            canRun: false,
            current: false,
            runLabel: "Retry update",
            runTitle: "Grid size must be an integer from 4 to 32.",
            stateLabel: "Needs attention",
        });
    });

    it.each([
        ["pending", false, "Update now", "Update queued"],
        ["updating", false, "Update now", "Update queued"],
        ["updating", true, "Updating…", "Updating"],
        ["failed", false, "Retry update", "Update failed"],
    ] as const)("describes a %s wall run (executing: %s)", (status, executing, run, state) => {
        const setup = describeSetup({
            matchesWall: false,
            operation: { ...IDLE, kind: "filmstrip", status, executing },
        });
        expect([setup.runLabel, setup.stateLabel]).toEqual([run, state]);
    });

    it("does not claim an analysis run as its own, but waits for it", () => {
        const setup = describeSetup({
            matchesWall: false,
            operation: { ...IDLE, kind: "analysis", status: "updating", executing: true },
        });
        expect(setup).toMatchObject({
            canRun: false,
            runLabel: "Update comparison",
            runTitle: "Wait for the wall update to finish",
        });
    });
});
