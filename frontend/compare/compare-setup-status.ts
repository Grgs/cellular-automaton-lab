/** How the fields compare with the wall, and the run button that says so. */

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

export interface CompareSetupCommit {
    element: HTMLElement;
    runButton: HTMLButtonElement;
    showStatus(inputs: CompareSetupInputs): CompareSetupStatus;
}

export function createCompareSetupCommit(): CompareSetupCommit {
    const state = el("span", {
        class: "compare-setup-state",
        role: "status",
        "aria-live": "polite",
        textContent: "Not run",
    });
    const runButton = el("button", { class: "compare-run compare-setup-run", type: "button" }, [
        "Run comparison",
    ]);

    return {
        element: el("div", { class: "compare-setup-commit" }, [state, runButton]),
        runButton,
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
            return status;
        },
    };
}
