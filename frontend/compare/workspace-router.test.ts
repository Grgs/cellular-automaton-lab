import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installFrontendGlobals } from "../test-helpers/bootstrap.js";
import type {
    AppBootstrapData,
    FilmstripRequest,
    RuleDefinition,
    SeedFilmstripResult,
    TopologySpec,
} from "../types/domain.js";
import type { SimulationBackend } from "../types/backend.js";
import { FEATURED_COMPARE_DEMO, FEATURED_COMPARE_DEMO_STILL_FRAME } from "./compare-options.js";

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
    return {
        getRules: async () => ({ rules: [] }),
        getCellCounts: async () => ({}),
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
            backend?: SimulationBackend;
        } = {},
    ): Promise<void> {
        const { mountWorkspaceRouter } = await import("./workspace-router.js");
        handles.push(
            mountWorkspaceRouter({
                backend: options.backend ?? fakeBackend(),
                bootstrapData: bootstrapData(),
                ...(options.wallTrigger ? { wallTrigger: options.wallTrigger } : {}),
                ...(options.labTrigger ? { labTrigger: options.labTrigger } : {}),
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

    it("opens the Lab where the earlier editor was", async () => {
        window.location.hash = "#/editor";
        await mount();

        await vi.waitFor(() => expect(enlargedBoard()).toBe("Square"), 5000);
        expect(window.location.hash).toBe("#/lab&focus=square");
        expect(document.documentElement.dataset.workspaceRoute).toBe("lab");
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
        const labTrigger = document.createElement("button");
        const wallTrigger = document.createElement("button");
        document.body.append(labTrigger, wallTrigger);
        await mount({ labTrigger, wallTrigger });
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

    it.each([
        ["a newer version's", "v2.bogus", "newer version"],
        ["a damaged", "v1.bogus", "damaged or incomplete"],
        [
            "a no longer known tiling's",
            `v1.${btoa(JSON.stringify({ seed: "1", rule: "conway", traversal: "bfs", grid_size: 8, geometries: ["gone"] })).replace(/=+$/, "")}`,
            "names no tiling",
        ],
    ])("shows the usual wall and says why for %s run link", async (_kind, body, reason) => {
        window.localStorage.clear();
        window.location.hash = `#/compare&run=${body}`;
        await mount();

        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(4);
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                reason,
            );
        });
        expect(window.location.hash).toBe("#/compare");
        expect(
            document.querySelector('.compare-filmstrip-btn[title="Play / pause"]')?.textContent,
        ).toBe("▶ Play");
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

    it("rests mid-run instead of autoplaying when the demo was already seen", async () => {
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
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-counter")?.textContent).toBe(
                `gen ${FEATURED_COMPARE_DEMO_STILL_FRAME}`,
            );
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

    describe("after a refresh", () => {
        const SESSION_KEY = "cellular-automaton-lab.wall-session.v1";
        const run = (seed: string, geometries: string[]) => ({
            seed,
            rule: "conway",
            traversal: "bfs",
            grid_size: 8,
            geometries,
        });
        const seedField = () =>
            document.querySelector<HTMLInputElement>('input.compare-field[type="text"]')?.value;
        const boardCount = () => document.querySelectorAll(".compare-filmstrip-board").length;

        beforeEach(() => window.sessionStorage.clear());
        afterEach(() => window.sessionStorage.clear());

        async function openLink(seed: string, geometries: string[]): Promise<void> {
            const { encodeCompareRunFragment } = await import("./compare-run-link.js");
            window.location.hash = `#${encodeCompareRunFragment(run(seed, geometries))}`;
        }

        /** Leave the page as a browser does, and load it again. */
        async function refresh(): Promise<void> {
            window.dispatchEvent(new Event("pagehide"));
            handles.pop()?.dispose();
            await mount();
        }

        it("keeps what became of a link, until another link is opened", async () => {
            await openLink("101", ["square", "hat-monotile"]);
            await mount();
            await vi.waitFor(() => expect(boardCount()).toBe(2), 5000);
            document.querySelectorAll<HTMLElement>(".compare-filmstrip-board-chrome")[1]?.click();
            document.querySelector<HTMLButtonElement>('[aria-label^="Remove selected"]')?.click();
            await vi.waitFor(() => expect(boardCount()).toBe(1));

            await refresh();
            await vi.waitFor(() => expect(boardCount()).toBe(1), 5000);
            expect(seedField()).toBe("101");

            window.dispatchEvent(new Event("pagehide"));
            handles.pop()?.dispose();
            await openLink("111", ["square", "penrose-p3-rhombs"]);
            await mount();
            await vi.waitFor(() => expect(boardCount()).toBe(2), 5000);
            expect(seedField()).toBe("111");
        });

        it("lands as usual when the featured wall was left as it was", async () => {
            const featuredRule: RuleDefinition = {
                name: FEATURED_COMPARE_DEMO.rule,
                display_name: "Featured",
                description: "",
                default_paint_state: 1,
                supports_randomize: true,
                states: [],
                rule_protocol: "universal-v1",
                supports_all_topologies: true,
                compatible_tiling_families: null,
            };
            await mount({
                backend: { ...fakeBackend(), getRules: async () => ({ rules: [featuredRule] }) },
            });
            await vi.waitFor(() => expect(boardCount()).toBe(4), 5000);
            window.dispatchEvent(new Event("pagehide"));
            expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull();
        });

        it.each([
            ["not JSON", "{"],
            ["another shape", '{"config":{"rule":7}}'],
            [
                "only tilings that are gone",
                JSON.stringify({ link: null, config: run("101", ["gone"]) }),
            ],
        ])("lands as usual when what was saved is %s", async (_kind, saved) => {
            window.sessionStorage.setItem(SESSION_KEY, saved);
            await mount();
            await vi.waitFor(() => expect(boardCount()).toBe(4), 5000);
        });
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
