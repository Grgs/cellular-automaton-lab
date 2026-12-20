import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installFrontendGlobals } from "../test-helpers/bootstrap.js";
import type {
    AppBootstrapData,
    FilmstripRequest,
    SeedFilmstripResult,
    SimulationSnapshot,
    TopologySpec,
} from "../types/domain.js";
import type { SimulationBackend } from "../types/controller.js";

function bootstrapData(): AppBootstrapData {
    const topology = (
        tiling_family: string,
        geometry: string,
        family: string,
    ): AppBootstrapData["topology_catalog"][number] => ({
        tiling_family,
        label: tiling_family,
        picker_group: family,
        picker_order: 0,
        mode_type: "adjacency",
        mode_label: "Mode",
        mode_labels: { edge: "Edge adjacency" },
        sizing_mode: "grid",
        family,
        render_kind: "square",
        viewport_sync_mode: "frontend",
        supported_adjacency_modes: ["edge"],
        default_adjacency_mode: "edge",
        default_rules: { edge: "conway" },
        geometry_keys: { edge: geometry },
        sizing_policy: { control: "cell_size", default: 16, min: 2, max: 64 },
    });
    return {
        app_defaults: {} as AppBootstrapData["app_defaults"],
        topology_catalog: [
            topology("Square", "square", "regular"),
            topology("Trihexagonal 3.6.3.6", "trihexagonal-3-6-3-6", "periodic"),
            topology("Penrose P3", "penrose-p3-rhombs", "aperiodic"),
            topology("Hat monotile", "hat-monotile", "aperiodic"),
        ],
        periodic_face_tilings: [],
        aperiodic_families: [],
        server_meta: { app_name: "test" },
        snapshot_version: 5,
    };
}

function fakeBackend(): SimulationBackend {
    const snapshot = {} as SimulationSnapshot;
    return {
        getState: async () => snapshot,
        getRules: async () => ({ rules: [] }),
        dispose: () => {},
        postControl: async () => snapshot,
        toggleCell: async () => snapshot,
        setCell: async () => snapshot,
        setCells: async () => snapshot,
        compareSeed: async () => ({
            rule_name: "conway",
            seed: "",
            seed_bits: 0,
            traversal: "bfs",
            steps: 1,
            grid_size: 16,
            degenerate: false,
            results: [],
        }),
        requestFilmstrip: vi.fn(
            async (request: FilmstripRequest): Promise<SeedFilmstripResult> => ({
                rule_name: request.rule ?? "conway",
                seed: request.seed,
                traversal: request.traversal ?? "bfs",
                frame_count: request.frames ?? 12,
                grid_size: request.grid_size ?? 12,
                tilings: request.geometries.map((geometry) => {
                    const topologySpec: TopologySpec = {
                        tiling_family: geometry,
                        adjacency_mode: "edge",
                        sizing_mode: "grid",
                        width: 2,
                        height: 2,
                        patch_depth: 0,
                    };
                    return {
                        geometry,
                        tiling_family: geometry,
                        family: "regular",
                        cell_count: 4,
                        topology: {
                            topology_revision: "t",
                            center: { x: 1, y: 1 },
                            neighbors: [],
                            topology_spec: topologySpec,
                            cells: [],
                        },
                        topology_spec: topologySpec,
                        frames: [{ "c:0:0": 1 }, { "c:1:0": 1 }],
                        extinction_step: null,
                        period: null,
                        note: null,
                    };
                }),
            }),
        ),
        previewTopology: async () => ({
            topology_revision: "t",
            center: { x: 1, y: 1 },
            neighbors: [],
            topology_spec: {
                tiling_family: "square",
                adjacency_mode: "edge",
                sizing_mode: "grid",
                width: 16,
                height: 16,
                patch_depth: 0,
            },
            cells: [],
        }),
    };
}

function memoryStorage(): Storage {
    const values = new Map<string, string>();
    return {
        get length() {
            return values.size;
        },
        clear(): void {
            values.clear();
        },
        getItem(key: string): string | null {
            return values.get(key) ?? null;
        },
        key(index: number): string | null {
            return [...values.keys()][index] ?? null;
        },
        removeItem(key: string): void {
            values.delete(key);
        },
        setItem(key: string, value: string): void {
            values.set(key, value);
        },
    };
}

function resetHash(): void {
    // Strip the hash without firing hashchange (live listeners are disposed first).
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

function markDemoSeenInStorage(): void {
    window.localStorage.setItem(
        "cellular-automaton-lab.compare.v1",
        JSON.stringify({ runs: [], tilingSets: [], demoSeenAt: 1 }),
    );
}

function backdrop(): HTMLElement | null {
    return document.querySelector<HTMLElement>(".wall-page");
}

function enlargedBoard(): string | null {
    return document.querySelector(".is-hero .compare-filmstrip-label")?.textContent ?? null;
}

describe("mountWorkspaceRouter", () => {
    const handles: Array<{ dispose(): void }> = [];

    async function mount(
        options: {
            wallTrigger?: HTMLButtonElement;
            labTrigger?: HTMLButtonElement;
            editorRoot?: HTMLElement;
            ensureEditorReady?: () => Promise<void>;
        } = {},
    ): Promise<void> {
        const { mountWorkspaceRouter } = await import("./workspace-router.js");
        handles.push(
            mountWorkspaceRouter({
                backend: fakeBackend(),
                bootstrapData: bootstrapData(),
                ...(options.wallTrigger ? { wallTrigger: options.wallTrigger } : {}),
                ...(options.labTrigger ? { labTrigger: options.labTrigger } : {}),
                ...(options.editorRoot ? { editorRoot: options.editorRoot } : {}),
                ...(options.ensureEditorReady
                    ? { ensureEditorReady: options.ensureEditorReady }
                    : {}),
            }),
        );
    }

    beforeEach(() => {
        installFrontendGlobals();
        vi.resetModules();
        Object.defineProperty(window, "localStorage", {
            configurable: true,
            value: memoryStorage(),
        });
        // Most cases exercise routing, not the demo; mark it seen up front and
        // let the demo-specific cases clear the flag.
        markDemoSeenInStorage();
        resetHash();
    });

    afterEach(() => {
        // Dispose routers so their hashchange listeners don't leak into later tests.
        while (handles.length > 0) {
            handles.pop()?.dispose();
        }
        resetHash();
        document.body.innerHTML = "";
        document.getElementById("workspace-router-styles")?.remove();
        document.getElementById("compare-panel-styles")?.remove();
        window.localStorage.clear();
        vi.restoreAllMocks();
    });

    it("lands on the wall for a bare URL", async () => {
        await mount();
        // Wait for the lazy panel import, whose cold transform can exceed waitFor's timeout.
        await vi.dynamicImportSettled();

        await vi.waitFor(() => {
            expect(backdrop()).not.toBeNull();
            expect(backdrop()?.hidden).toBe(false);
        });
        expect(document.querySelector(".wall-page")).not.toBeNull();
        // The wall never renders a floating toggle or watch banner.
        expect(document.querySelector(".compare-toggle")).toBeNull();
        expect(document.querySelector(".compare-watch-banner")).toBeNull();
    });

    it("waits for the lazy panel before dispatching a Compare menu command", async () => {
        const { mountWorkspaceRouter } = await import("./workspace-router.js");
        const handle = mountWorkspaceRouter({
            backend: fakeBackend(),
            bootstrapData: bootstrapData(),
        });
        handles.push(handle);

        await handle.executeCompareMenuCommand({ type: "open-config", tab: "saved" });

        expect(document.querySelector(".compare-config-sheet")?.classList.contains("is-open")).toBe(
            true,
        );
        expect(document.querySelector<HTMLElement>("#compare-config-panel-saved")?.hidden).toBe(
            false,
        );
    });

    it("never loads the wall for the old editor", async () => {
        window.location.hash = "#/editor";
        await mount();

        expect(document.querySelector(".wall-page")).toBeNull();
        expect(document.querySelector<HTMLElement>(".wall-loading-veil")?.hidden).toBe(true);
    });

    it("enlarges a board for a #/lab deep link, without counting as the demo", async () => {
        window.localStorage.clear();
        window.location.hash = "#/lab";
        await mount();

        await vi.waitFor(() => expect(enlargedBoard()).toBe("Square"), 5000);
        expect(window.location.hash).toBe("#/lab&focus=square");
        expect(document.querySelector(".compare-filmstrip-btn")?.textContent).not.toContain(
            "Pause",
        );
        expect(window.localStorage.getItem("cellular-automaton-lab.compare.v1")).toBeNull();
    });

    it("says why a shared board cannot be opened, over the usual wall", async () => {
        window.location.hash = "#share=v1.abc";
        await mount();

        await vi.waitFor(
            () =>
                expect(document.querySelector(".compare-status")?.textContent).toMatch(/^Error: /),
            5000,
        );
        expect(window.location.hash).not.toContain("share=");
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(4);
    });

    it("opens the wall for the legacy #/compare alias", async () => {
        window.location.hash = "#/compare";
        await mount();

        await vi.waitFor(() => {
            expect(backdrop()?.hidden).toBe(false);
        });
    });

    it("switches between the whole wall and an enlarged board from the header", async () => {
        const editorRoot = document.createElement("section");
        const labTrigger = document.createElement("button");
        const wallTrigger = document.createElement("button");
        document.body.append(editorRoot, labTrigger, wallTrigger);
        const ensureEditorReady = vi.fn(async () => {});
        await mount({ editorRoot, labTrigger, wallTrigger, ensureEditorReady });
        await vi.waitFor(
            () => expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(4),
            5000,
        );
        const route = () => document.documentElement.dataset.workspaceRoute;
        expect(route()).toBe("wall");
        expect(wallTrigger.getAttribute("aria-current")).toBe("page");
        expect(labTrigger.hasAttribute("aria-current")).toBe(false);

        labTrigger.click();
        await vi.waitFor(() => expect(enlargedBoard()).toBe("Square"));
        expect(backdrop()?.hidden).toBe(false);
        expect(route()).toBe("lab");
        expect(labTrigger.getAttribute("aria-current")).toBe("page");
        expect(wallTrigger.hasAttribute("aria-current")).toBe(false);

        // Clearing the hash fires no hashchange, so the trigger must act by itself.
        wallTrigger.click();
        await vi.waitFor(() => expect(enlargedBoard()).toBeNull());
        expect(window.location.hash).toBe("");
        expect(route()).toBe("wall");

        // Enlarging from the board itself moves the header too.
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        expect(route()).toBe("lab");
        expect(editorRoot.hidden).toBe(true);
        expect(ensureEditorReady).not.toHaveBeenCalled();
    });

    it("swaps the wall for the old editor and back, booting it once", async () => {
        const editorRoot = document.createElement("section");
        const wallTrigger = document.createElement("button");
        document.body.append(editorRoot, wallTrigger);
        const ensureEditorReady = vi.fn(async () => {});
        await mount({ editorRoot, wallTrigger, ensureEditorReady });
        await vi.waitFor(() => expect(backdrop()?.hidden).toBe(false));

        for (let visit = 0; visit < 2; visit += 1) {
            window.location.hash = "#/editor";
            window.dispatchEvent(new Event("hashchange"));
            expect(backdrop()?.hidden).toBe(true);
            expect(editorRoot.hidden).toBe(false);
            wallTrigger.click();
            await vi.waitFor(() => expect(backdrop()?.hidden).toBe(false));
            expect(editorRoot.hidden).toBe(true);
            expect(window.location.hash).toBe("");
        }
        expect(ensureEditorReady).toHaveBeenCalledTimes(1);
    });

    it("leaves an enlarged board for the old editor without losing its address", async () => {
        const editorRoot = document.createElement("section");
        document.body.append(editorRoot);
        window.location.hash = "#/lab";
        await mount({ editorRoot, ensureEditorReady: async () => {} });
        await vi.waitFor(() => expect(enlargedBoard()).toBe("Square"), 5000);

        window.location.hash = "#/editor";
        window.dispatchEvent(new Event("hashchange"));
        await vi.waitFor(() => expect(editorRoot.hidden).toBe(false));
        expect(window.location.hash).toBe("#/editor");
        expect(document.documentElement.dataset.workspaceRoute).toBe("editor");
    });

    it("restores a run link without starting the run", async () => {
        const { encodeCompareRunFragment } = await import("./compare-run-link.js");
        window.location.hash = `#${encodeCompareRunFragment({
            seed: "101",
            rule: "conway",
            traversal: "row-major",
            grid_size: 8,
            geometries: ["square"],
        })}`;
        await mount();

        await vi.waitFor(() => {
            expect(
                document.querySelector<HTMLInputElement>('input.compare-field[type="text"]')?.value,
            ).toBe("101");
        });
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toBe(
            "Loaded run link — 1 tilings ready.",
        );
    });

    it("surfaces a status message for a run link it cannot open", async () => {
        // A newer-version run slot the current build cannot decode.
        window.location.hash = "#run=v2.bogus";
        await mount();

        await vi.waitFor(() => {
            expect(backdrop()?.hidden).toBe(false);
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "newer version",
            );
        });
    });

    it("autoplays the featured demo once on a first visit", async () => {
        window.localStorage.clear();
        await mount();

        await vi.waitFor(() => {
            expect(backdrop()?.hidden).toBe(false);
        });
        // The demo applied its curated config (shape seed) and marked itself seen.
        await vi.waitFor(() => {
            const shapeSelect = [
                ...document.querySelectorAll<HTMLSelectElement>("select.compare-dock-select"),
            ].find((select) =>
                [...select.options].some((option) => option.value === "r-pentomino"),
            );
            expect(shapeSelect?.value).toBe("r-pentomino");
        });
        const raw = window.localStorage.getItem("cellular-automaton-lab.compare.v1") ?? "{}";
        expect(typeof JSON.parse(raw).demoSeenAt).toBe("number");
    });

    it("loads the default filmstrip without autoplay when the demo was already seen", async () => {
        await mount();

        await vi.waitFor(() => {
            expect(backdrop()?.hidden).toBe(false);
        });
        const shapeSelect = [
            ...document.querySelectorAll<HTMLSelectElement>("select.compare-dock-select"),
        ].find((select) => [...select.options].some((option) => option.value === "r-pentomino"));
        expect(shapeSelect?.value).toBe("r-pentomino");
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(4);
        });
        expect(
            document.querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[title="Play / pause"]',
            )?.textContent,
        ).toBe("▶ Play");
    });

    it("does not autoplay the demo over a run link, even on a first visit", async () => {
        window.localStorage.clear();
        const { encodeCompareRunFragment } = await import("./compare-run-link.js");
        window.location.hash = `#${encodeCompareRunFragment({
            seed: "101",
            rule: "conway",
            traversal: "bfs",
            grid_size: 8,
            geometries: ["square"],
        })}`;
        await mount();

        await vi.waitFor(() => {
            expect(
                document.querySelector<HTMLInputElement>('input.compare-field[type="text"]')?.value,
            ).toBe("101");
        });
        const raw = window.localStorage.getItem("cellular-automaton-lab.compare.v1");
        expect(raw).toBeNull();
    });

    it("disposes the panel and the loading veil", async () => {
        await mount();
        await vi.waitFor(() => {
            expect(document.querySelector(".wall-page")).not.toBeNull();
        });

        handles.pop()?.dispose();
        expect(document.querySelector(".wall-page")).toBeNull();
        expect(document.querySelector(".wall-loading-veil")).toBeNull();
    });
});
