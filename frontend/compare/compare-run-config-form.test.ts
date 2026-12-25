import { describe, expect, it } from "vitest";
import { FEATURED_WALLS } from "./compare-featured-walls.js";
import { createCompareRunConfigForm } from "./compare-run-config-form.js";
import type { CompareRunConfig } from "./compare-run-link.js";
import { WIRE_SEED } from "./compare-wire-seed.js";

function formWith(config: Partial<CompareRunConfig>) {
    const form = createCompareRunConfigForm();
    for (const rule of ["conway", "wireworld"]) {
        form.ruleSelect.add(new Option(rule, rule));
    }
    const choose = (select: HTMLSelectElement, value: string): void => {
        select.value = value;
        select.dispatchEvent(new Event("change"));
    };
    form.write({
        seed: "0111",
        rule: "conway",
        traversal: "bfs",
        grid_size: 16,
        geometries: [],
        ...config,
    });
    return {
        form,
        choose,
        chooseRule(rule: string, keepSeed = false): void {
            form.ruleSelect.value = rule;
            form.followRule({ keepSeed });
        },
        run: () => form.runConfig(form.ruleSelect.value, []),
    };
}

describe("the Wire seed", () => {
    it("is the one the WireWorld wall runs", () => {
        const wall = FEATURED_WALLS.find(({ config }) => config.rule === "wireworld")!;
        const { form, run } = formWith(wall.config);
        expect(form.shapeSelect.value).toBe("wire");
        expect(run()).toEqual({ ...wall.config, geometries: [] });
    });

    it("comes and goes with the rule, leaving the user's own bits alone", () => {
        for (const pattern of ["acorn", undefined]) {
            const { chooseRule, run } = formWith(pattern ? { pattern } : {});
            const before = run();
            chooseRule("wireworld");
            expect(run()).toMatchObject({ seed: WIRE_SEED });
            expect(run().pattern).toBeUndefined();
            chooseRule("conway");
            expect(run()).toEqual(before);
        }
    });

    it("does not replace a seed that has wires, or one that drawings rest on", () => {
        const own = formWith({ seed: "1233" });
        own.chooseRule("wireworld");
        expect(own.run().seed).toBe("1233");

        const drawnOn = formWith({ pattern: "acorn" });
        drawnOn.chooseRule("wireworld", true);
        expect(drawnOn.run().pattern).toBe("acorn");
        drawnOn.choose(drawnOn.form.shapeSelect, "wire");
        drawnOn.chooseRule("conway", true);
        expect(drawnOn.form.shapeSelect.value).toBe("");
        expect(drawnOn.run().seed).toBe(WIRE_SEED);
    });

    it("gives a drawing of your own some wires to start from", () => {
        const { form, choose, chooseRule, run } = formWith({ pattern: "acorn" });
        chooseRule("wireworld");
        choose(form.shapeSelect, "");
        expect(form.seedInput.value).toBe(WIRE_SEED);
        expect(run().seed).toBe(WIRE_SEED);
    });
});
