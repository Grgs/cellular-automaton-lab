import { createCanvasGridView } from "./canvas-view.js";
import { createHttpSimulationBackend } from "./api.js";
import { bootstrapDataFromWindow } from "./bootstrap-data.js";
import { elements } from "./dom.js";
import { createAppController } from "./app-controller.js";
import { mountWorkspaceRouter, type WorkspaceRouterHandle } from "./compare/workspace-router.js";
import { installReviewApi } from "./review-api.js";
import { wireShellMenu } from "./shell/shell-menu.js";
import type { AppController, InitAppOptions } from "./types/controller-app.js";

function handleAppError(error: unknown): void {
    console.error(error);
}

let activeController: AppController | null = null;
let disposeReviewApi: (() => void) | null = null;
let disposeShellMenu: (() => void) | null = null;
let workspaceRouter: WorkspaceRouterHandle | null = null;

export function disposeApp(): void {
    workspaceRouter?.dispose();
    workspaceRouter = null;
    disposeReviewApi?.();
    disposeReviewApi = null;
    disposeShellMenu?.();
    disposeShellMenu = null;
    activeController?.dispose();
    activeController = null;
    window.__appReady = false;
}

/**
 * Boot the shell. The old editor's controller is lazy: only `#/editor` runs
 * `controller.init()`, through the router's `ensureEditorReady`.
 * `window.__appReady` flips true once the initial route has settled, which for
 * `#/editor` includes the controller boot, so its bindings exist before tests
 * and tools start clicking.
 */
export async function initApp(options: InitAppOptions = {}): Promise<void> {
    window.__appReady = false;
    if (!elements.grid) {
        throw new Error("Missing grid canvas element.");
    }
    disposeApp();
    const backend = options.backend ?? createHttpSimulationBackend();
    const bootstrapData = options.bootstrapData ?? bootstrapDataFromWindow();

    let controllerPromise: Promise<AppController> | null = null;
    function ensureController(): Promise<AppController> {
        if (!controllerPromise) {
            controllerPromise = (async () => {
                const gridView = createCanvasGridView({ canvas: elements.grid! });
                const controller = createAppController({
                    elements,
                    gridView,
                    backend,
                    onError: handleAppError,
                });
                await controller.init();
                activeController = controller;
                disposeReviewApi = installReviewApi({ controller, gridView, elements });
                return controller;
            })();
        }
        return controllerPromise;
    }

    workspaceRouter = mountWorkspaceRouter({
        backend,
        bootstrapData,
        wallHost: elements.wallRoot,
        editorRoot: elements.labRoot,
        wallTrigger: elements.wallViewBtn,
        labTrigger: elements.openLabBtn,
        ensureEditorReady: async () => {
            await ensureController();
        },
    });
    disposeShellMenu = wireShellMenu({
        wallTrigger: elements.wallViewBtn,
        labTrigger: elements.openLabBtn,
        executeCompareMenuCommand: (command) => workspaceRouter?.executeCompareMenuCommand(command),
    });
    await workspaceRouter.initialRouteSettled();
    window.__appReady = true;
}
