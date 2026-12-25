/**
 * The seed for WireWorld, whose electrons move only along wires. No seed shape
 * has any, so from one every board stops after two generations.
 *
 * It is an ordinary bit seed, and runs, links, and saved walls hold it as one.
 * Only the Seed menu gives it a name.
 */

import type { CompareRunConfig } from "./compare-run-link.js";

/** Its value in the Seed menu; never a run's `pattern`. */
export const WIRE_CHOICE = "wire";

/** One electron, head and tail, in the middle of a patch of conductors. */
export const WIRE_SEED = `12${"3".repeat(200)}`;

export function needsWires(ruleName: string): boolean {
    return ruleName === "wireworld";
}

/** Whether a bit seed has a conductor in it. */
export function hasWires(seed: string): boolean {
    return seed.includes("3");
}

/** Whether a run stops early for want of wires. */
export function lacksWires({ rule, pattern, seed }: CompareRunConfig): boolean {
    return needsWires(rule) && (Boolean(pattern) || !hasWires(seed));
}

/** Whether the Seed menu shows a run's seed as Wire. */
export function isWireRun({ rule, pattern, seed }: CompareRunConfig): boolean {
    return needsWires(rule) && !pattern && seed === WIRE_SEED;
}
