/**
 * Lightweight, eagerly-loaded router for the app's destinations: the comparison
 * wall (the landing view), the Lab (the wall with one board enlarged for editing),
 * and the earlier single-board editor. The wall and the Lab are one view; this
 * router owns whether it or the old editor is visible and which header tab is
 * active.
 *
 * The URL hash is the source of truth. A bare hash resolves to the wall, so a
 * newcomer lands on the synchronized side-by-side; `#/lab` or a board share link
 * opens with a board enlarged. Everything heavy is lazy: the compare panel module
 * is imported the first time it is shown, and the old editor's controller boots
 * (via `ensureEditorReady`) only at `#/editor`.
 *
 * On a first visit (no run/share slot, demo not yet seen) the wall autoplays
 * the curated featured comparison so the app opens on something alive.
 */

import type { AppBootstrapData } from "../types/domain.js";
import type { SimulationBackend } from "../types/controller.js";
import { FEATURED_COMPARE_DEMO } from "./compare-options.js";
import {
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

// Just enough styling for the loading veil shown while a destination gets
// ready (the wall's panel chunk, or the Lab's first controller boot).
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

/* The old editor's backdrop lives outside #lab-root so its fixed sheet can cover the
   viewport. Suspend it by route as well as by drawer state: late editor renders
   must not make it interactive over the comparison wall. */
:root:not([data-workspace-route="editor"]) #drawer-backdrop {
    display: none !important;
    pointer-events: none !important;
}
`;

export interface MountWorkspaceRouterOptions {
    backend: SimulationBackend;
    bootstrapData: AppBootstrapData;
    /** The static shell host the compare panel mounts into. */
    wallHost?: HTMLElement | null;
    /** The static shell root that contains the old editor. */
    editorRoot?: HTMLElement | null;
    /** Header button that shows the whole wall. */
    wallTrigger?: HTMLButtonElement | null;
    /** Header button that enlarges a board. */
    labTrigger?: HTMLButtonElement | null;
    /** Boot the old editor's controller; awaited before it is interactive. */
    ensureEditorReady?: () => Promise<void>;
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
    const editorRoot = options.editorRoot ?? null;
    const previousWorkspaceRoute = document.documentElement.getAttribute("data-workspace-route");

    const loadingVeil = document.createElement("div");
    loadingVeil.className = "wall-loading-veil";
    loadingVeil.hidden = true;
    loadingVeil.setAttribute("aria-live", "polite");
    document.body.append(loadingVeil);

    let panel: ComparePanelHandle | null = null;
    let panelLoadPromise: Promise<void> | null = null;
    let editorReadyPromise: Promise<void> | null = null;
    let lastAppliedRunBody: string | null = null;
    let lastOpenedShareBody: string | null = null;
    let demoConsidered = false;
    let disposed = false;

    async function applyRunFromHashIfPresent(): Promise<void> {
        const activePanel = panel;
        if (!activePanel || disposed) {
            return;
        }
        const body = readCompareRunBodyFromHash(window.location.hash);
        if (!body || body === lastAppliedRunBody) {
            return;
        }
        // Mark this body handled up front so a malformed link is reported once,
        // not re-processed on every later hashchange.
        lastAppliedRunBody = body;
        try {
            const config = decodeCompareRunFragment(window.location.hash);
            if (!config) {
                return;
            }
            await activePanel.applyRunConfig(config, { keepAddress: true });
        } catch (error) {
            if (error instanceof CompareRunLinkDecodeError) {
                activePanel.reportRunLinkError(error.message);
            } else {
                console.error(error);
                activePanel.reportRunLinkError("This run link could not be opened.");
            }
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
        // The address must not keep naming a board that is not shown.
        const { hash, pathname, search } = window.location;
        window.history.replaceState(null, "", `${pathname}${search}${clearShareFragment(hash)}`);
        showRoute(resolveShellRoute(window.location.hash));
        await maybeRunDefaultFilmstrip({ autoplay: false });
        panel.followAddress();
        panel.reportRunLinkError(`Error: ${problem}`);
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
            writeHash(hashForGallery(current));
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
            workspaceStatus.textContent = {
                wall: "Compare workspace",
                lab: "Lab editor",
                editor: "Old editor",
            }[route];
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
        if (editorRoot) {
            editorRoot.hidden = route !== "editor";
        }
        if (wallHost !== document.body) {
            wallHost.hidden = route === "editor";
        }
        markTab(options.labTrigger, route === "lab");
        markTab(options.wallTrigger, route === "wall");
        document
            .getElementById("shell-menu-compare")
            ?.toggleAttribute("aria-current", route === "wall");
        document.getElementById("shell-menu-lab")?.toggleAttribute("aria-current", route === "lab");
    }

    /** Keep the wall populated; first visit autoplays, later visits load paused. */
    async function maybeRunDefaultFilmstrip({ autoplay = true } = {}): Promise<void> {
        if (demoConsidered || disposed || !panel) {
            return;
        }
        const { hash } = window.location;
        const route = resolveShellRoute(hash);
        if (route === "editor") {
            return;
        }
        demoConsidered = true;
        // A run or share link is an explicit destination; don't play over it.
        if (readCompareRunBodyFromHash(hash) || hash.includes("share=")) {
            return;
        }
        // An enlarged board is there to be edited, so it waits on its seed.
        if (isCompareDemoSeen() || route === "lab" || !autoplay) {
            await panel.runDefaultFilmstrip(FEATURED_COMPARE_DEMO);
            return;
        }
        // Mark seen before running so a failing demo never becomes a reload loop.
        markCompareDemoSeen();
        await panel.runFeaturedDemo(FEATURED_COMPARE_DEMO);
    }

    /** Show what the address names on a panel that is already open. */
    async function showAddress(): Promise<void> {
        if (await openSharedBoardIfPresent()) {
            return;
        }
        await applyRunFromHashIfPresent();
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
                    // The address may have moved to the old editor while the chunk loaded.
                    openOnMount: resolveShellRoute(window.location.hash) !== "editor",
                    onRouteChange: () => showRoute(resolveShellRoute(window.location.hash)),
                });
                await showAddress();
            } finally {
                panelLoadPromise = null;
                if (resolveShellRoute(window.location.hash) !== "editor") {
                    loadingVeil.hidden = true;
                }
            }
        })();
        return panelLoadPromise;
    }

    /** Boot the old editor (once) behind the veil, then reveal it. */
    async function openEditor(): Promise<void> {
        if (!editorReadyPromise && options.ensureEditorReady) {
            loadingVeil.textContent = "Preparing the old editor…";
            loadingVeil.hidden = false;
            editorReadyPromise = options.ensureEditorReady();
        }
        try {
            await editorReadyPromise;
        } finally {
            if (!disposed && resolveShellRoute(window.location.hash) === "editor") {
                loadingVeil.hidden = true;
            }
        }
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
        const route = resolveShellRoute(window.location.hash);
        showRoute(route);
        if (route !== "editor") {
            return loadAndOpen();
        }
        panel?.close();
        return openEditor();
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
        if (resolveShellRoute(window.location.hash) === "editor") {
            navigateTo("wall");
            showRoute("wall");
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
