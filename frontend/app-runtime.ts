import { mountWorkspaceRouter, type WorkspaceRouterHandle } from "./compare/workspace-router.js";
import { wireShellMenu } from "./shell/shell-menu.js";
import type { SimulationBackend } from "./types/backend.js";
import type { AppBootstrapData } from "./types/domain.js";

export interface InitAppOptions {
    backend: SimulationBackend;
    bootstrapData: AppBootstrapData;
}

let disposeShellMenu: (() => void) | null = null;
let workspaceRouter: WorkspaceRouterHandle | null = null;

function button(id: string): HTMLButtonElement | null {
    const element = document.getElementById(id);
    return element instanceof HTMLButtonElement ? element : null;
}

export function disposeApp(): void {
    workspaceRouter?.dispose();
    workspaceRouter = null;
    disposeShellMenu?.();
    disposeShellMenu = null;
    window.__appReady = false;
}

/**
 * Mount the wall and the header around it. `window.__appReady` flips true once
 * the route in the address is on screen, so tests and tools can start clicking.
 */
export async function initApp({ backend, bootstrapData }: InitAppOptions): Promise<void> {
    disposeApp();
    const wallTrigger = button("wall-view-btn");
    const labTrigger = button("open-lab-btn");
    workspaceRouter = mountWorkspaceRouter({
        backend,
        bootstrapData,
        wallHost: document.getElementById("wall-root"),
        wallTrigger,
        labTrigger,
    });
    disposeShellMenu = wireShellMenu({
        wallTrigger,
        labTrigger,
        executeCompareMenuCommand: (command) => workspaceRouter?.executeCompareMenuCommand(command),
    });
    await workspaceRouter.initialRouteSettled();
    window.__appReady = true;
}
