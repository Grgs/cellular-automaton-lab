/**
 * The app's entry. Everything runs in the browser from data Python exported at
 * build time: the bootstrap catalog and one file per tiling under `wall-data/`.
 */

import { fetchBootstrapData, installBootstrapData } from "./bootstrap-data.js";
import { createWallBackend } from "./standalone/wall-backend.js";

const startedAt = performance.now();

function renderStartupError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    const container = document.getElementById("app-startup-error") ?? document.body;
    container.removeAttribute("hidden");
    container.textContent = `The app failed to start: ${message}`;
    container.classList.add("startup-error-visible");
}

async function startApp(): Promise<void> {
    const bootstrapData = installBootstrapData(
        await fetchBootstrapData(
            new URL(/* @vite-ignore */ "../standalone-bootstrap.json", import.meta.url).toString(),
        ),
    );
    const { disposeApp, initApp } = await import("./app-runtime.js");
    await initApp({
        backend: createWallBackend(
            new URL(/* @vite-ignore */ "../wall-data/", import.meta.url).toString(),
        ),
        bootstrapData,
    });
    window.__appStartupMs = performance.now() - startedAt;
    window.addEventListener("pagehide", () => disposeApp(), { once: true });
}

startApp().catch((error) => {
    console.error("Failed to start the app", error);
    renderStartupError(error);
});
