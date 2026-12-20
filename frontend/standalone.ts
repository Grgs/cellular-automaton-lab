import { fetchBootstrapData, installBootstrapData } from "./bootstrap-data.js";
import { resolveShellRoute } from "./compare/compare-route.js";
import { createWallBackend } from "./standalone/wall-backend.js";
import { createDeferredStandaloneEnvironment } from "./standalone/worker-client.js";
import type { LiveForkCapability } from "./types/controller.js";

let disposeStandaloneApp = (): void => {};
const standaloneStartupStartedAt = performance.now();

interface StartupStage {
    message: string;
    detail: string;
}

const STARTUP_STAGE_LOADING_DATA: StartupStage = {
    message: "Loading app data",
    detail: "Reading bundled defaults and topology catalog.",
};

const STARTUP_STAGE_STARTING_PYTHON: StartupStage = {
    message: "Starting Python runtime",
    detail: "Loading Pyodide, bundled Python sources, and the first board.",
};

function startupOverlayElements(): {
    overlay: HTMLElement | null;
    message: HTMLElement | null;
    detail: HTMLElement | null;
} {
    return {
        overlay: document.getElementById("standalone-startup-overlay"),
        message: document.getElementById("standalone-startup-message"),
        detail: document.getElementById("standalone-startup-detail"),
    };
}

function setStartupPending(isPending: boolean): void {
    const appFrame = document.getElementById("app-frame");
    if (!appFrame) {
        return;
    }
    appFrame.classList.toggle("standalone-startup-pending", isPending);
    appFrame.toggleAttribute("inert", isPending);
    appFrame.setAttribute("aria-busy", isPending ? "true" : "false");
}

function showStartupOverlay(stage: StartupStage): void {
    const { overlay, message, detail } = startupOverlayElements();
    setStartupPending(true);
    if (overlay) {
        overlay.hidden = false;
        overlay.setAttribute("aria-hidden", "false");
        overlay.classList.remove("is-error");
    }
    if (message) {
        message.textContent = stage.message;
    }
    if (detail) {
        detail.textContent = stage.detail;
        detail.hidden = false;
    }
}

function hideStartupOverlay(): void {
    const { overlay } = startupOverlayElements();
    setStartupPending(false);
    if (!overlay) {
        return;
    }
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    overlay.classList.remove("is-error");
}

export function renderStartupError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    const { overlay, message: overlayMessage, detail } = startupOverlayElements();
    setStartupPending(true);
    if (overlay) {
        overlay.hidden = false;
        overlay.setAttribute("aria-hidden", "false");
        overlay.classList.add("is-error");
    }
    if (overlayMessage) {
        overlayMessage.textContent = "Standalone runtime failed to initialize";
    }
    if (detail) {
        detail.textContent = message;
        detail.hidden = false;
    }
    const container = document.getElementById("app-startup-error") ?? document.body;
    container.removeAttribute("hidden");
    container.textContent = `Standalone runtime failed to initialize: ${message}`;
    container.classList.add("startup-error-visible");
}

function installPageLifecycleDisposal(): void {
    window.addEventListener(
        "pagehide",
        () => {
            disposeStandaloneApp();
        },
        { once: true },
    );
}

export async function startStandaloneApp(): Promise<void> {
    showStartupOverlay(STARTUP_STAGE_LOADING_DATA);
    const bootstrapData = installBootstrapData(
        await fetchBootstrapData(
            new URL(/* @vite-ignore */ "../standalone-bootstrap.json", import.meta.url).toString(),
        ),
    );
    // The wall runs from exported boards. Python starts when the Lab, a fork,
    // or a setup outside that export first needs it.
    const environment = createDeferredStandaloneEnvironment(bootstrapData, (error) => {
        // The wall reports its own failed requests and keeps its boards; the
        // Lab cannot work without the runtime.
        if (resolveShellRoute(window.location.hash) === "lab") {
            renderStartupError(error);
        }
    });
    if (resolveShellRoute(window.location.hash) === "lab") {
        showStartupOverlay(STARTUP_STAGE_STARTING_PYTHON);
    }
    const { disposeApp, initApp } = await import("./app-runtime.js");
    // Intentionally terse: this profiler-only seam lives in the tightly
    // budgeted standalone entry chunk; the repo-owned browser tool is its only consumer.
    window.__sf = environment.runtimeEnvironment.liveForks as Extract<
        LiveForkCapability,
        { kind: "supported" }
    >;
    disposeStandaloneApp = disposeApp;
    await initApp({
        backend: createWallBackend(
            environment.backend,
            new URL(/* @vite-ignore */ "../wall-data/", import.meta.url).toString(),
        ),
        bootstrapData,
        runtimeEnvironment: environment.runtimeEnvironment,
    });
    window.__standaloneStartupMs = performance.now() - standaloneStartupStartedAt;
    hideStartupOverlay();
    installPageLifecycleDisposal();
}

startStandaloneApp().catch((error) => {
    console.error("Failed to initialize standalone app", error);
    renderStartupError(error);
});
