/** Fixtures and page helpers shared by the comparison-wall suites. */

import { afterEach, beforeEach, expect, vi } from "vitest";

import { installFrontendGlobals } from "./bootstrap.js";
import type {
    AppBootstrapData,
    CompareRequest,
    SeedComparisonResult,
    SeedFilmstripResult,
    SimulationSnapshot,
} from "../types/domain.js";
import type { SimulationBackend } from "../types/controller.js";
import type { GridView } from "../types/controller-view.js";
import type { FocusPaneServices } from "../pane/pane-core.js";
import type { ComparePanelHandle } from "../compare/compare-panel.js";

export function bootstrapData(): AppBootstrapData {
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
        app_defaults: {
            simulation: {
                topology_spec: {
                    tiling_family: "square",
                    adjacency_mode: "edge",
                    sizing_mode: "grid",
                    width: 16,
                    height: 16,
                    patch_depth: 0,
                },
                speed: 5,
                rule: "conway",
                min_grid_size: 2,
                max_grid_size: 64,
                min_patch_depth: 0,
                max_patch_depth: 6,
                min_speed: 1,
                max_speed: 30,
            },
            ui: { cell_size: 12, min_cell_size: 8, max_cell_size: 24, storage_key: "ui" },
            theme: { default: "light", storage_key: "theme" },
        },
        topology_catalog: [
            topology("Square", "square", "regular"),
            topology("Hex", "hex", "regular"),
            topology("Kagome", "kagome", "mixed"),
            topology("Periodic Face", "periodic-face", "periodic"),
            topology("Spectre", "spectre", "aperiodic"),
            topology("Penrose", "penrose", "aperiodic"),
        ],
        periodic_face_tilings: [],
        aperiodic_families: [],
        server_meta: { app_name: "test" },
        snapshot_version: 5,
    };
}

export function comparisonResult(): SeedComparisonResult {
    return {
        rule_name: "conway",
        seed: "111",
        seed_bits: 3,
        traversal: "bfs",
        steps: 5,
        grid_size: 16,
        degenerate: false,
        results: [
            {
                geometry: "square",
                tiling_family: "square",
                family: "regular",
                cell_count: 100,
                seed_bits: 3,
                seed_cells: 3,
                initial_population: 3,
                final_population: 4,
                normalized_population: 1.33,
                classification: "still-life",
                period: 1,
                steps_run: 2,
                extinction_step: null,
                note: null,
                population: [3, 4, 4],
                change_rate: [0.04, 0],
                topology_spec: {
                    tiling_family: "square",
                    adjacency_mode: "edge",
                    sizing_mode: "grid",
                    width: 16,
                    height: 16,
                    patch_depth: 0,
                },
                initial_cells_by_id: { "c:1:1": 1, "c:2:1": 1, "c:1:2": 1 },
                final_cells_by_id: { "c:1:1": 1, "c:2:1": 1 },
            },
        ],
    };
}

export function fakeBackend() {
    const snapshot = {} as SimulationSnapshot;
    const compareSeed = vi.fn(async (_request: CompareRequest) => comparisonResult());
    const backend: SimulationBackend = {
        getState: async () => snapshot,
        getRules: async () => ({
            rules: [
                {
                    name: "conway",
                    display_name: "Conway",
                    description: "",
                    default_paint_state: 1,
                    supports_randomize: true,
                    states: [],
                    rule_protocol: "universal-v1",
                    supports_all_topologies: true,
                    compatible_tiling_families: null,
                },
                {
                    name: "wireworld",
                    display_name: "WireWorld",
                    description: "",
                    default_paint_state: 1,
                    supports_randomize: true,
                    states: [],
                    rule_protocol: "universal-v1",
                    supports_all_topologies: true,
                    compatible_tiling_families: null,
                },
                {
                    name: "kagome-life",
                    display_name: "Kagome Life",
                    description: "",
                    default_paint_state: 1,
                    supports_randomize: true,
                    states: [],
                    rule_protocol: "mixed-v1",
                    supports_all_topologies: false,
                    compatible_tiling_families: ["Kagome"],
                },
            ],
        }),
        dispose: () => {},
        postControl: async () => snapshot,
        toggleCell: async () => snapshot,
        setCell: async () => snapshot,
        setCells: async () => snapshot,
        compareSeed,
        requestFilmstrip: async () => ({
            rule_name: "conway",
            seed: "",
            traversal: "bfs",
            frame_count: 0,
            grid_size: 12,
            tilings: [],
        }),
        previewTopology: async () => ({
            topology_revision: "t",
            topology_spec: {
                tiling_family: "square",
                adjacency_mode: "edge",
                sizing_mode: "grid",
                width: 16,
                height: 16,
                patch_depth: 0,
            },
            cells: [
                {
                    id: "c:1:1",
                    kind: "square",
                    center: { x: 0.5, y: 0.5 },
                    vertices: [
                        { x: 0, y: 0 },
                        { x: 1, y: 0 },
                        { x: 1, y: 1 },
                        { x: 0, y: 1 },
                    ],
                },
            ],
        }),
    };
    return { backend, compareSeed };
}

export function twoBoardFilmstrip(): SeedFilmstripResult {
    const board = (geometry: string) => ({
        geometry,
        tiling_family: geometry,
        family: "regular",
        cell_count: 100,
        topology: {} as never,
        topology_spec: {
            tiling_family: geometry,
            adjacency_mode: "edge",
            sizing_mode: "grid",
            width: 16,
            height: 16,
            patch_depth: 0,
        },
        frames: [{ "c:1:1": 1 }, { "c:2:1": 1 }],
        extinction_step: null,
        period: null,
        note: null,
        // Pull-back map for edit mode: bit i of the seed lands on seed_order[i].
        seed_order: ["c:1:1", "c:2:1"],
    });
    return {
        rule_name: "conway",
        seed: "111",
        traversal: "bfs",
        frame_count: 2,
        grid_size: 16,
        tilings: [board("square"), board("hex")],
    };
}

/** Three boards: above the two-board minimum, so selected-board removal is safe. */
export function threeBoardFilmstrip(): SeedFilmstripResult {
    const base = twoBoardFilmstrip();
    const third = { ...base.tilings[0]!, geometry: "tri", tiling_family: "tri" };
    return { ...base, tilings: [...base.tilings, third] };
}

export function fourBoardFilmstrip(): SeedFilmstripResult {
    const base = twoBoardFilmstrip();
    const extra = ["kagome", "periodic-face"].map((geometry) => ({
        ...base.tilings[0]!,
        geometry,
        tiling_family: geometry,
    }));
    return { ...base, tilings: [...base.tilings, ...extra] };
}

export function filmstripFor(
    geometries: readonly string[],
    { frameCount = 4 }: { frameCount?: number } = {},
): SeedFilmstripResult {
    const template = twoBoardFilmstrip().tilings[0]!;
    return {
        ...twoBoardFilmstrip(),
        frame_count: frameCount,
        tilings: geometries.map((geometry) => ({
            ...template,
            geometry,
            tiling_family: geometry,
            frames: Array.from({ length: frameCount }, (_, index) => ({
                [`c:${index + 1}:1`]: 1,
            })),
        })),
    };
}

export function fakeGridView(): GridView {
    return {
        render: vi.fn(),
        getCellFromPointerEvent: () => null,
        setPreviewCells: vi.fn(),
        clearPreview: vi.fn(),
        setHoveredCell: vi.fn(),
        setSelectedCells: vi.fn(),
        getSelectedCells: () => [],
        setGestureOutline: vi.fn(),
        flashGestureOutline: vi.fn(),
        clearGestureOutline: vi.fn(),
    };
}

export function forkSnapshot(): SimulationSnapshot {
    return {
        topology_spec: {
            tiling_family: "square",
            adjacency_mode: "edge",
            sizing_mode: "grid",
            width: 16,
            height: 16,
            patch_depth: 0,
        },
        speed: 5,
        running: false,
        generation: 9,
        state_revision: 0,
        state_epoch: 1,
        rule: {
            name: "conway",
            display_name: "Conway",
            description: "",
            default_paint_state: 1,
            supports_randomize: true,
            states: [{ value: 1, label: "Live", color: "#000", paintable: true }],
            rule_protocol: "universal-v1",
            supports_all_topologies: true,
            compatible_tiling_families: null,
        },
        topology_revision: "rev",
        topology: {
            topology_revision: "rev",
            topology_spec: {
                tiling_family: "square",
                adjacency_mode: "edge",
                sizing_mode: "grid",
                width: 16,
                height: 16,
                patch_depth: 0,
            },
            width: 16,
            height: 16,
            cells: [{ id: "c:1:1", kind: "square", neighbors: [] }],
        },
        cell_states: [0],
    };
}

export function memoryStorage(): Storage {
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

export function deferred<T>(): {
    promise: Promise<T>;
    resolve: (value: T) => void;
    reject: (reason: unknown) => void;
} {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((nextResolve, nextReject) => {
        resolve = nextResolve;
        reject = nextReject;
    });
    return { promise, resolve, reject };
}

export function clickRunAnalysis(): void {
    const button = [...document.querySelectorAll<HTMLButtonElement>(".compare-run")].find(
        (candidate) => candidate.textContent === "Run analysis",
    );
    if (!button) {
        throw new Error("missing Run analysis button");
    }
    button.click();
}

export function setTilingSearch(query: string): void {
    const search = document.querySelector<HTMLInputElement>(".compare-tilings-search");
    if (!search) {
        throw new Error("missing tiling search");
    }
    search.value = query;
    search.dispatchEvent(new Event("input", { bubbles: true }));
}

export function clickPreset(label: string): void {
    const button = [...document.querySelectorAll<HTMLButtonElement>(".compare-mini")].find(
        (candidate) => candidate.textContent === label,
    );
    if (!button) {
        throw new Error(`missing preset ${label}`);
    }
    button.click();
}

export function clickButton(label: string): void {
    const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
        (candidate) => candidate.textContent === label,
    );
    if (!button) {
        throw new Error(`missing button ${label}`);
    }
    button.click();
}

export function activePresetLabels(): string[] {
    return [...document.querySelectorAll<HTMLButtonElement>(".compare-tilings-presets button")]
        .filter((button) => button.getAttribute("aria-pressed") === "true")
        .map((button) => button.textContent ?? "");
}

export function tilingLabels(): string[] {
    return [...document.querySelectorAll<HTMLElement>(".compare-tiling span")].map(
        (node) => node.textContent ?? "",
    );
}

export function checkedTilingLabels(): string[] {
    return [...document.querySelectorAll<HTMLLabelElement>(".compare-tiling")]
        .filter((label) => label.querySelector<HTMLInputElement>("input")?.checked)
        .map((label) => label.querySelector("span")?.textContent ?? "");
}

export function disabledTilingLabels(): string[] {
    return [...document.querySelectorAll<HTMLLabelElement>(".compare-tiling")]
        .filter((label) => label.querySelector<HTMLInputElement>("input")?.disabled)
        .map((label) => label.querySelector("span")?.textContent ?? "");
}

export function selectedChipLabels(): string[] {
    return [...document.querySelectorAll<HTMLElement>(".compare-selected-chip-label")].map(
        (node) => node.textContent ?? "",
    );
}

export function removeSelectedChip(label: string): void {
    const chip = [...document.querySelectorAll<HTMLButtonElement>(".compare-selected-chip")].find(
        (candidate) => candidate.textContent?.includes(label),
    );
    if (!chip) {
        throw new Error(`missing selected chip ${label}`);
    }
    chip.click();
}

export function summaryText(): string {
    return document.querySelector<HTMLElement>(".compare-tilings-summary")?.textContent ?? "";
}

export function familyHeaderTexts(): string[] {
    return [...document.querySelectorAll<HTMLElement>(".compare-tilings-family")].map((header) => {
        const family = header.querySelector<HTMLElement>("span:nth-child(2)")?.textContent ?? "";
        const count = header.querySelector<HTMLElement>(".compare-family-count")?.textContent ?? "";
        return `${family} ${count}`;
    });
}

export function menuByLabel(label: string): HTMLDetailsElement {
    const menu = [...document.querySelectorAll<HTMLDetailsElement>(".compare-action-menu")].find(
        (candidate) => candidate.querySelector("summary")?.textContent === label,
    );
    if (!menu) {
        throw new Error(`missing action menu ${label}`);
    }
    return menu;
}

export function clickMenuItem(menuLabel: string, itemLabel: string): void {
    const menu = menuByLabel(menuLabel);
    menu.open = true;
    const item = [...menu.querySelectorAll<HTMLButtonElement>(".compare-action-menu-item")].find(
        (candidate) => candidate.textContent === itemLabel,
    );
    if (!item) {
        throw new Error(`missing ${itemLabel} in ${menuLabel} menu`);
    }
    item.click();
}

export async function mountWithLoadedFilmstrip(overrides?: {
    onOpenPattern?: (pattern: unknown) => void;
    focusPaneServices?: FocusPaneServices;
}): Promise<{
    handle: ComparePanelHandle;
    filmstripRequest: ReturnType<typeof vi.fn>;
    sourceFilmstrip: SeedFilmstripResult;
    seedField: HTMLInputElement;
    editToggle: HTMLButtonElement;
}> {
    const { mountComparePanel } = await import("../compare/compare-panel.js");
    const { backend } = fakeBackend();
    const sourceFilmstrip = twoBoardFilmstrip();
    const filmstripRequest = vi.fn(async () => sourceFilmstrip);
    const handle = mountComparePanel({
        openOnMount: true,
        backend: { ...backend, requestFilmstrip: filmstripRequest },
        bootstrapData: bootstrapData(),
        ...(overrides?.onOpenPattern ? { onOpenPattern: overrides.onOpenPattern } : {}),
        ...(overrides?.focusPaneServices ? { focusPaneServices: overrides.focusPaneServices } : {}),
    });
    const seedField = [
        ...document.querySelectorAll<HTMLInputElement>('input.compare-field[type="text"]'),
    ].find((input) => /^[01\s,]*$/.test(input.value));
    if (!seedField) {
        throw new Error("seed field not found");
    }
    seedField.value = "101";
    seedField.dispatchEvent(new Event("input", { bubbles: true }));
    [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
        .find((button) => button.textContent === "Run comparison")
        ?.click();
    await vi.waitFor(() => {
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
    });
    const editToggle = document.querySelector<HTMLButtonElement>(".compare-edit-toggle");
    if (!editToggle) {
        throw new Error("edit toggle not found");
    }
    return { handle, filmstripRequest, sourceFilmstrip, seedField, editToggle };
}

export function paintCell(cellId: string): void {
    const polygon = document.querySelector(`.compare-filmstrip-board [data-cell-id="${cellId}"]`);
    expect(polygon).not.toBeNull();
    polygon?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

/** Per-test DOM, storage, and module isolation for suites that mount the wall. */
export function useComparePanelEnvironment(): void {
    beforeEach(() => {
        installFrontendGlobals();
        vi.resetModules();
        Object.defineProperty(window, "localStorage", {
            configurable: true,
            value: memoryStorage(),
        });
    });

    afterEach(() => {
        document.body.innerHTML = "";
        document.getElementById("compare-panel-styles")?.remove();
        window.history.replaceState(null, "", "/");
        window.localStorage?.clear();
        vi.restoreAllMocks();
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
    });
}
