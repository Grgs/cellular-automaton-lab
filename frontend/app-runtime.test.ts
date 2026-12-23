import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppBootstrapData } from "./types/domain.js";

const bootstrapData: AppBootstrapData = {
    app_defaults: {
        simulation: {
            topology_spec: {
                tiling_family: "square",
                adjacency_mode: "edge",
                sizing_mode: "grid",
                width: 10,
                height: 6,
                patch_depth: 0,
            },
            speed: 5,
            rule: "life",
            min_grid_size: 4,
            max_grid_size: 200,
            min_patch_depth: 0,
            max_patch_depth: 6,
            min_speed: 1,
            max_speed: 30,
        },
        ui: {
            cell_size: 12,
            min_cell_size: 8,
            max_cell_size: 24,
            storage_key: "ui-key",
        },
        theme: {
            default: "light",
            storage_key: "theme-key",
        },
    },
    topology_catalog: [
        {
            tiling_family: "square",
            label: "Square",
            picker_group: "Regular",
            picker_order: 1,
            mode_type: "adjacency",
            mode_label: "Mode",
            mode_labels: { edge: "Edge adjacency" },
            sizing_mode: "grid",
            family: "regular",
            render_kind: "regular_grid",
            viewport_sync_mode: "grid",
            supported_adjacency_modes: ["edge"],
            default_adjacency_mode: "edge",
            default_rules: { edge: "life" },
            geometry_keys: { edge: "square" },
            sizing_policy: {
                control: "cell_size",
                default: 12,
                min: 4,
                max: 48,
            },
        },
    ],
    periodic_face_tilings: [],
    aperiodic_families: [],
    server_meta: { app_name: "Cellular Automaton Lab" },
    snapshot_version: 5,
};

function installAppShell(): void {
    document.body.innerHTML = `
        <main id="app-frame">
            <header id="shell-header">
                <button id="wall-view-btn" type="button">Compare</button>
                <button id="open-lab-btn" type="button">Lab</button>
            </header>
            <section id="wall-root"></section>
        </main>
    `;
}

function fakeBackend() {
    return {
        getRules: vi.fn(async () => ({ rules: [] })),
        getCellCounts: vi.fn(async () => ({})),
        requestFilmstrip: vi.fn(),
        previewTopology: vi.fn(),
    };
}

afterEach(() => {
    document.body.replaceChildren();
    vi.resetModules();
    vi.restoreAllMocks();
});

describe("app runtime", () => {
    it("mounts the wall and the header, then reports ready", async () => {
        installAppShell();
        const backend = fakeBackend();
        const disposeRouter = vi.fn();
        let settle = (): void => {};
        const mountWorkspaceRouter = vi.fn((_options: unknown) => ({
            initialRouteSettled: () => new Promise<void>((resolve) => (settle = resolve)),
            executeCompareMenuCommand: vi.fn(),
            dispose: disposeRouter,
        }));
        vi.doMock("./compare/workspace-router.js", () => ({ mountWorkspaceRouter }));

        const { disposeApp, initApp } = await import("./app-runtime.js");
        const started = initApp({ backend, bootstrapData });
        await vi.waitFor(() => expect(mountWorkspaceRouter).toHaveBeenCalledOnce());
        // Not ready until the route in the address is on screen.
        expect(window.__appReady).toBe(false);
        settle();
        await started;

        const routerOptions = mountWorkspaceRouter.mock.calls[0]![0] as {
            backend: unknown;
            wallTrigger?: HTMLButtonElement | null;
            labTrigger?: HTMLButtonElement | null;
            wallHost?: HTMLElement | null;
        };
        expect(routerOptions.backend).toBe(backend);
        expect(routerOptions.wallTrigger).toBe(document.getElementById("wall-view-btn"));
        expect(routerOptions.labTrigger).toBe(document.getElementById("open-lab-btn"));
        expect(routerOptions.wallHost).toBe(document.getElementById("wall-root"));
        expect(window.__appReady).toBe(true);

        disposeApp();
        expect(disposeRouter).toHaveBeenCalledOnce();
        expect(window.__appReady).toBe(false);
    });
});
