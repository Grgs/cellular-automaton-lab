/**
 * Lightweight, eagerly-loaded router for the app's two destinations: the
 * comparison wall (the landing view) and the Lab (the wall with one board
 * enlarged for editing). They are one view; this router loads it, opens what the
 * address names, and marks the active header tab.
 *
 * The URL hash is the source of truth. A bare hash resolves to the wall, so a
 * newcomer lands on the synchronized side-by-side; `#/lab` or a board share link
 * opens with a board enlarged. The compare panel module is imported the first
 * time it is shown.
 *
 * On a first visit (no run/share slot, demo not yet seen) the wall autoplays
 * the curated featured comparison so the app opens on something alive.
 */

import type { AppBootstrapData } from "../types/domain.js";
import type { SimulationBackend } from "../types/backend.js";
import { FEATURED_COMPARE_DEMO } from "./compare-options.js";
import {
    clearCompareRunFragment,
    CompareRunLinkDecodeError,
    decodeCompareRunFragment,
    readCompareRunBodyFromHash,
} from "./compare-run-link.js";
import type { ComparePanelHandle } from "./compare-panel.js";
import { hashForGallery, hashForLab, resolveShellRoute, type ShellRoute } from "./compare-route.js";
import {
    clearShareFragment,
    decodeShareFragment,
    readShareBodyFromHash,
    ShareLinkDecodeError,
} from "../share-link.js";
import { isCompareDemoSeen, markCompareDemoSeen } from "./compare-storage.js";
import type { CompareMenuCommand } from "./compare-menu-command.js";

const ROUTER_STYLE_ID = "workspace-router-styles";

// Just enough styling for the loading veil shown while the wall's chunk loads.
const ROUTER_STYLES = `
.wall-loading-veil {
    position: fixed;
    inset: 0;
    z-index: 65;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--panel-strong, #fff);
    color: var(--muted, #6d756f);
    font-family: var(--sans, sans-serif);
    font-size: 14px;
}
.wall-loading-veil[hidden] { display: none; }
`;

export interface MountWorkspaceRouterOptions {
    backend: SimulationBackend;
    bootstrapData: AppBootstrapData;
    /** The static shell host the compare panel mounts into. */
    wallHost?: HTMLElement | null;
    /** Header button that shows the whole wall. */
    wallTrigger?: HTMLButtonElement | null;
    /** Header button that enlarges a board. */
    labTrigger?: HTMLButtonElement | null;
}

export interface WorkspaceRouterHandle {
    /** Resolves once the landing route is displayed and interactive. */
    initialRouteSettled(): Promise<void>;
    /** Ensure Compare is ready, then execute a semantic command in its workspace. */
    executeCompareMenuCommand(command: CompareMenuCommand): Promise<void>;
    dispose(): void;
}

function ensureRouterStyles(): void {
    if (document.getElementById(ROUTER_STYLE_ID)) {
        return;
    }
    const style = document.createElement("style");
    style.id = ROUTER_STYLE_ID;
    style.textContent = ROUTER_STYLES;
    document.head.append(style);
}

export function mountWorkspaceRouter(options: MountWorkspaceRouterOptions): WorkspaceRouterHandle {
    ensureRouterStyles();
    const wallHost = options.wallHost ?? document.body;
    const previousWorkspaceRoute = document.documentElement.getAttribute("data-workspace-route");

    const loadingVeil = document.createElement("div");
    loadingVeil.className = "wall-loading-veil";
    loadingVeil.hidden = true;
    loadingVeil.setAttribute("aria-live", "polite");
    document.body.append(loadingVeil);

    let panel: ComparePanelHandle | null = null;
    let panelLoadPromise: Promise<void> | null = null;
    let lastAppliedRunBody: string | null = null;
    let lastOpenedShareBody: string | null = null;
    let demoConsidered = false;
    let disposed = false;

    /** Show the usual wall in place of a link that cannot be opened, and say why. */
    async function replaceUnusableLink(problem: string, nextHash: string): Promise<void> {
        // The address must not keep naming something that is not shown.
        const { pathname, search } = window.location;
        window.history.replaceState(null, "", `${pathname}${search}${nextHash}`);
        showRoute(resolveShellRoute(window.location.hash));
        await maybeRunDefaultFilmstrip({ autoplay: false });
        panel?.followAddress();
        panel?.reportRunLinkError(`Error: ${problem}`);
    }

    /** Load the run in the address; true when its link could not be opened. */
    async function applyRunFromHashIfPresent(): Promise<boolean> {
        const activePanel = panel;
        if (!activePanel || disposed) {
            return false;
        }
        const body = readCompareRunBodyFromHash(window.location.hash);
        if (!body || body === lastAppliedRunBody) {
            return false;
        }
        // Mark this body handled up front so a malformed link is reported once,
        // not re-processed on every later hashchange.
        lastAppliedRunBody = body;
        try {
            const config = decodeCompareRunFragment(window.location.hash);
            if (config) {
                await activePanel.applyRunConfig(config, { keepAddress: true });
            }
            return false;
        } catch (error) {
            const { hash } = window.location;
            if (readCompareRunBodyFromHash(hash) !== body) {
                // The user has gone elsewhere since.
                return false;
            }
            const isLinkProblem = error instanceof CompareRunLinkDecodeError;
            if (!isLinkProblem) {
                console.error(error);
            }
            // Coming back to the same link explains it again.
            lastAppliedRunBody = null;
            await replaceUnusableLink(
                isLinkProblem ? error.message : "This run link could not be opened.",
                clearCompareRunFragment(hash),
            );
            return true;
        }
    }

    /** Open the board in the address; true when that is what the wall now shows. */
    async function openSharedBoardIfPresent(): Promise<boolean> {
        const body =
            resolveShellRoute(window.location.hash) === "lab"
                ? readShareBodyFromHash(window.location.hash)
                : null;
        if (!panel || disposed || !body || body === lastOpenedShareBody) {
            return false;
        }
        lastOpenedShareBody = body;
        let problem: string | null;
        try {
            const pattern = decodeShareFragment(window.location.hash);
            problem = pattern
                ? await panel.openSharedPattern(pattern)
                : "This link holds no board.";
        } catch (error) {
            if (!(error instanceof ShareLinkDecodeError)) {
                console.error(error);
            }
            problem =
                error instanceof ShareLinkDecodeError
                    ? error.message
                    : "This shared board could not be opened.";
        }
        if (problem === null || readShareBodyFromHash(window.location.hash) !== body) {
            // Opened, or the user has gone elsewhere since.
            demoConsidered = true;
            return true;
        }
        await replaceUnusableLink(problem, clearShareFragment(window.location.hash));
        return true;
    }

    function writeHash(next: string): void {
        const current = window.location.hash;
        if (next === current) {
            return;
        }
        if (next === "") {
            // Strip the hash without leaving a bare "#". This does not fire a
            // hashchange, but callers only reach it when the destination state
            // is already applied.
            window.history.replaceState(
                null,
                "",
                `${window.location.pathname}${window.location.search}`,
            );
        } else {
            window.location.hash = next;
        }
    }

    // The hash is the source of truth for which destination is active, so each is
    // deep-linkable and back/forward navigable. Navigation mirrors into the hash;
    // a hashchange (e.g. the back button) drives the display.
    function navigateTo(route: "wall" | "lab"): void {
        const current = window.location.hash;
        if (route === "wall") {
            const gallery = hashForGallery(current);
            if (gallery === current) {
                // Already here, unless the atlas covers the wall.
                panel?.followAddress();
            }
            writeHash(gallery);
        } else if (resolveShellRoute(current) !== "lab") {
            writeHash(hashForLab(current));
        }
    }

    function markTab(trigger: HTMLButtonElement | null | undefined, isCurrent: boolean): void {
        if (!trigger) {
            return;
        }
        trigger.hidden = false;
        trigger.classList.toggle("is-active", isCurrent);
        trigger.setAttribute("aria-pressed", isCurrent ? "true" : "false");
        if (isCurrent) {
            trigger.setAttribute("aria-current", "page");
        } else {
            trigger.removeAttribute("aria-current");
        }
    }

    function showRoute(route: ShellRoute): void {
        document.documentElement.dataset.workspaceRoute = route;
        const workspaceStatus = document.getElementById("shell-workspace-status");
        if (workspaceStatus) {
            workspaceStatus.textContent = route === "lab" ? "Lab editor" : "Compare workspace";
        }
        const routeContext = document.getElementById("shell-route-context");
        const sharedBoardOpen = route !== "wall" && window.location.hash.includes("share=");
        if (!sharedBoardOpen) {
            // Coming back to the same link opens it again.
            lastOpenedShareBody = null;
        }
        if (routeContext) {
            routeContext.hidden = !sharedBoardOpen;
            routeContext.textContent = sharedBoardOpen ? "Shared board" : "";
        }
        markTab(options.labTrigger, route === "lab");
        markTab(options.wallTrigger, route === "wall");
        document
            .getElementById("shell-menu-compare")
            ?.toggleAttribute("aria-current", route === "wall");
        document.getElementById("shell-menu-lab")?.toggleAttribute("aria-current", route === "lab");
    }

    /** Keep the wall populated; first visit autoplays, later visits rest mid-run, paused. */
    async function maybeRunDefaultFilmstrip({ autoplay = true } = {}): Promise<void> {
        if (demoConsidered || disposed || !panel) {
            return;
        }
        const { hash } = window.location;
        const route = resolveShellRoute(hash);
        demoConsidered = true;
        // A run or share link is an explicit destination; don't play over it.
        if (readCompareRunBodyFromHash(hash) || hash.includes("share=")) {
            return;
        }
        // An enlarged board is there to be edited, so it waits on its seed.
        if (route === "lab") {
            await panel.runDefaultFilmstrip(FEATURED_COMPARE_DEMO);
            return;
        }
        if (isCompareDemoSeen() || !autoplay) {
            await panel.runFeaturedDemo(FEATURED_COMPARE_DEMO, { paused: true });
            return;
        }
        // Mark seen before running so a failing demo never becomes a reload loop.
        markCompareDemoSeen();
        await panel.runFeaturedDemo(FEATURED_COMPARE_DEMO);
    }

    /** Put back the wall this tab showed before a refresh, if it had one of its own. */
    async function restoreSession(): Promise<boolean> {
        if (!(await panel?.restoreSession())) {
            return false;
        }
        // The wall has moved on from the link in the address, so that stays closed.
        const { hash } = window.location;
        lastAppliedRunBody = readCompareRunBodyFromHash(hash);
        lastOpenedShareBody = readShareBodyFromHash(hash);
        demoConsidered = true;
        return true;
    }

    /** Show what the address names on a panel that is already open. */
    async function showAddress(): Promise<void> {
        if (await openSharedBoardIfPresent()) {
            return;
        }
        if (await applyRunFromHashIfPresent()) {
            return;
        }
        panel?.followAddress();
        // The default comparison is real compute; the route counts as settled
        // once the wall is on screen.
        void maybeRunDefaultFilmstrip();
    }

    function loadAndOpen(): Promise<void> {
        if (disposed) {
            return Promise.resolve();
        }
        if (panel) {
            panel.open();
            return showAddress();
        }
        if (panelLoadPromise) {
            return panelLoadPromise;
        }
        panelLoadPromise = (async () => {
            loadingVeil.textContent = "Preparing the comparison wall…";
            loadingVeil.hidden = false;
            try {
                const { mountComparePanel } = await import("./compare-panel.js");
                if (disposed) {
                    return;
                }
                panel = mountComparePanel({
                    backend: options.backend,
                    bootstrapData: options.bootstrapData,
                    host: wallHost,
                    openOnMount: true,
                    onRouteChange: () => showRoute(resolveShellRoute(window.location.hash)),
                });
                if (!(await restoreSession())) {
                    await showAddress();
                }
            } finally {
                panelLoadPromise = null;
                loadingVeil.hidden = true;
            }
        })();
        return panelLoadPromise;
    }

    /**
     * Resolve the destination for the current hash. Returns a promise that
     * settles when the destination is displayed and interactive (used for the
     * initial landing; later transitions are fire-and-forget).
     */
    function syncFromHash(): Promise<void> {
        if (disposed) {
            return Promise.resolve();
        }
        showRoute(resolveShellRoute(window.location.hash));
        return loadAndOpen();
    }

    function onHashChange(): void {
        void syncFromHash();
    }

    function onWallTriggerClick(): void {
        navigateTo("wall");
        // Entering the wall can strip the hash to empty via replaceState, which
        // fires no hashchange; resolve the destination explicitly.
        void syncFromHash();
    }

    function onLabTriggerClick(): void {
        navigateTo("lab");
        void syncFromHash();
    }

    async function executeCompareMenuCommand(command: CompareMenuCommand): Promise<void> {
        if (disposed) {
            return;
        }
        await loadAndOpen();
        panel?.executeMenuCommand(command);
    }

    options.wallTrigger?.addEventListener("click", onWallTriggerClick);
    options.labTrigger?.addEventListener("click", onLabTriggerClick);
    window.addEventListener("hashchange", onHashChange);
    // Resolve the landing destination for the hash present on first load.
    const initialSettled = syncFromHash();

    return {
        initialRouteSettled: () => initialSettled,
        executeCompareMenuCommand,
        dispose(): void {
            disposed = true;
            window.removeEventListener("hashchange", onHashChange);
            options.wallTrigger?.removeEventListener("click", onWallTriggerClick);
            options.labTrigger?.removeEventListener("click", onLabTriggerClick);
            panel?.dispose();
            panel = null;
            loadingVeil.remove();
            if (previousWorkspaceRoute === null) {
                document.documentElement.removeAttribute("data-workspace-route");
            } else {
                document.documentElement.setAttribute(
                    "data-workspace-route",
                    previousWorkspaceRoute,
                );
            }
        },
    };
}
