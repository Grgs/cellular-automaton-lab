/** The strip above the wall: seed, rule, tilings, run state, and the run button. */

import { MIN_WALL_TILINGS } from "./compare-capacity.js";
import { element as el } from "./compare-dom.js";
import type { CompareWorkspaceState } from "./compare-workspace-store.js";

export const WAIT_FOR_WALL_UPDATE = "Wait for the wall update to finish";

export interface CompareSetupInputs {
    /** Why the current fields cannot run, if they cannot. */
    problem: string | null;
    selectedCount: number;
    hasWall: boolean;
    /** The wall on screen was built from exactly these fields. */
    matchesWall: boolean;
    operation: CompareWorkspaceState["operation"];
}

export interface CompareSetupStatus {
    canRun: boolean;
    /** The fields are valid and the wall already shows them. */
    current: boolean;
    /** The wall shows an earlier setup. */
    stale: boolean;
    failed: boolean;
    runLabel: string;
    runTitle: string;
    stateLabel: string;
}

export function describeCompareSetup(inputs: CompareSetupInputs): CompareSetupStatus {
    const { problem, selectedCount, hasWall, matchesWall, operation } = inputs;
    const running = operation.executing;
    const ownsOperation = operation.kind === "filmstrip";
    const enoughTilings = selectedCount >= MIN_WALL_TILINGS;
    const current = problem === null && hasWall && matchesWall;
    const stale = hasWall && !current && enoughTilings;
    const failed = operation.status === "failed" && ownsOperation;
    // Queued but not yet executing: debouncing, or launched without an open
    // request bracket (cache hits never open one).
    const queued =
        ownsOperation &&
        (operation.status === "pending" || (operation.status === "updating" && !running));
    const building = running && ownsOperation;
    const verb = hasWall ? "Update" : "Run";

    const runTitle = running
        ? WAIT_FOR_WALL_UPDATE
        : (problem ??
          (!enoughTilings
              ? "Select at least two tilings to run a comparison"
              : current
                ? "The wall already matches this setup"
                : stale
                  ? "Update the wall with the changed setup"
                  : "Run every selected tiling on a shared clock"));

    const [settledRunLabel, settledStateLabel] = current
        ? ["Up to date", "Current"]
        : stale
          ? ["Update comparison", "Changes pending"]
          : ["Run comparison", "Not run"];
    // Later cases win: a failed or queued run outranks how the wall compares.
    let runLabel = problem ? "Check setup" : settledRunLabel;
    let stateLabel = settledStateLabel;
    if (building) {
        runLabel = hasWall ? "Updating…" : "Running…";
        stateLabel = hasWall ? "Updating" : "Running";
    }
    if (queued) {
        runLabel = `${verb} now`;
        stateLabel = `${verb} queued`;
    }
    if (failed) {
        runLabel = `Retry ${verb.toLowerCase()}`;
        stateLabel = `${verb} failed`;
    }
    if (problem) {
        stateLabel = "Needs attention";
    }
    return {
        canRun: !running && enoughTilings && problem === null,
        current,
        stale,
        failed,
        runLabel,
        runTitle,
        stateLabel,
    };
}

export interface CompareSetupStrip {
    element: HTMLElement;
    seedButton: HTMLButtonElement;
    tilingsButton: HTMLButtonElement;
    runButton: HTMLButtonElement;
    showSeed(label: string, title: string): void;
    showTilings(label: string, title: string): void;
    showStatus(inputs: CompareSetupInputs): CompareSetupStatus;
}

function summaryButton(
    label: string,
    value: HTMLElement,
    attributes: { class: string; title: string; "aria-label": string },
): HTMLButtonElement {
    return el("button", { ...attributes, type: "button" }, [
        el("span", { class: "compare-setup-label", textContent: label }),
        el("span", { class: "compare-setup-action-row" }, [
            value,
            el("span", { class: "compare-setup-action-text", textContent: "Edit" }),
        ]),
    ]);
}

function summaryValue(text: string): HTMLElement {
    return el("strong", { class: "compare-setup-value", textContent: text, title: text });
}

export function createCompareSetupStrip(ruleSelect: HTMLSelectElement): CompareSetupStrip {
    const seedValue = summaryValue("Bits");
    const tilingsValue = summaryValue("Loading");
    const state = el("span", {
        class: "compare-setup-state",
        role: "status",
        "aria-live": "polite",
        textContent: "Not run",
    });
    const runButton = el("button", { class: "compare-run compare-setup-run", type: "button" }, [
        "Run comparison",
    ]);
    const seedButton = summaryButton("Seed", seedValue, {
        class: "compare-setup-item compare-setup-action compare-seed-summary",
        title: "Edit the shared seed",
        "aria-label": "Edit comparison seed",
    });
    const tilingsButton = summaryButton("Tilings", tilingsValue, {
        class: "compare-setup-item compare-setup-action",
        title: "Choose the tilings on the wall",
        "aria-label": "Choose tilings on the wall",
    });
    const strip = el(
        "section",
        { class: "compare-setup-strip", "aria-label": "Comparison setup" },
        [
            seedButton,
            el("div", { class: "compare-setup-item compare-setup-status" }, [
                el("span", { class: "compare-setup-label", textContent: "Rule" }),
                ruleSelect,
            ]),
            tilingsButton,
            el("div", { class: "compare-setup-commit" }, [state, runButton]),
        ],
    );

    return {
        element: strip,
        seedButton,
        tilingsButton,
        runButton,
        showSeed(label, title): void {
            seedValue.textContent = label;
            seedValue.title = title;
        },
        showTilings(label, title): void {
            tilingsValue.textContent = label;
            tilingsValue.title = title;
        },
        showStatus(inputs): CompareSetupStatus {
            const status = describeCompareSetup(inputs);
            const running = inputs.operation.executing;
            runButton.disabled = !status.canRun || status.current;
            runButton.textContent = status.runLabel;
            runButton.title = status.runTitle;
            state.textContent = status.stateLabel;
            for (const node of [runButton, state]) {
                node.classList.toggle("is-current", status.current && !running);
                node.classList.toggle("is-stale", status.stale && !running);
            }
            state.classList.toggle(
                "is-error",
                inputs.problem !== null || (status.failed && !running),
            );
            strip.dataset.state = status.current
                ? "current"
                : status.stale
                  ? "stale"
                  : inputs.problem
                    ? "invalid"
                    : "not-run";
            return status;
        },
    };
}
