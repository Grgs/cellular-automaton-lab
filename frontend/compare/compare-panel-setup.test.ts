import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    comparisonResult,
    fakeBackend,
    twoBoardFilmstrip,
    clickRunAnalysis,
    setTilingSearch,
    clickPreset,
    clickButton,
    activePresetLabels,
    tilingLabels,
    checkedTilingLabels,
    disabledTilingLabels,
    selectedChipLabels,
    removeSelectedChip,
    summaryText,
    familyHeaderTexts,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type { AppBootstrapData, FilmstripRequest } from "../types/domain.js";
import type { SimulationBackend } from "../types/controller.js";

describe("comparison wall setup", () => {
    useComparePanelEnvironment();

    it("mounts hidden, opens via the handle, and renders no trigger of its own", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({ backend, bootstrapData: bootstrapData() });
        const page = document.querySelector<HTMLElement>(".wall-page");
        // The workspace router owns opening; the panel renders no toggle button.
        expect(document.querySelector(".compare-toggle")).toBeNull();
        expect(page?.hidden).toBe(true);
        // Default representative selection: both regular grids + one per other family.
        expect(document.querySelectorAll(".compare-tiling input:checked")).toHaveLength(5);
        expect(activePresetLabels()).toEqual(["Representative"]);

        handle.open();
        expect(page?.hidden).toBe(false);
        handle.dispose();
        expect(document.querySelector(".wall-page")).toBeNull();
    });

    it("shows empty saved-state hints and disables unavailable saved actions", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        const hints = [...document.querySelectorAll<HTMLElement>(".compare-saved-empty")].map(
            (hint) => hint.textContent,
        );
        expect(hints).toEqual([
            "No saved runs yet. Name the current setup and choose Save run.",
            "No saved tiling sets yet. Select tilings, name the set, and choose Save set.",
        ]);
        expect(
            document.querySelector<HTMLSelectElement>('select[aria-label="Saved compare runs"]')
                ?.disabled,
        ).toBe(true);
        const loadRun = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
            (button) => button.textContent === "Load run",
        );
        const deleteSet = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
            (button) => button.textContent === "Delete set",
        );
        expect(loadRun?.disabled).toBe(true);
        expect(deleteSet?.disabled).toBe(true);
        handle.dispose();
    });

    it("filters tilings by search without changing the selected set", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        expect(summaryText()).toBe("5 / 6 selected · Regular 2 · Mixed 2 · Aperiodic 1");
        expect(selectedChipLabels()).toEqual([
            "Square",
            "Hex",
            "Kagome",
            "Periodic Face",
            "Spectre",
        ]);
        expect(familyHeaderTexts()).toEqual([
            "regular 2/2",
            "mixed 1/1",
            "periodic 1/1",
            "aperiodic 1/2",
        ]);

        setTilingSearch("Penrose");
        expect(tilingLabels()).toEqual(["Penrose"]);
        expect(checkedTilingLabels()).toEqual([]);
        expect(selectedChipLabels()).toContain("Square");
        expect(selectedChipLabels()).toContain("Spectre");
        expect(summaryText()).toBe("5 / 6 selected · Regular 2 · Mixed 2 · Aperiodic 1");
        expect(familyHeaderTexts()).toEqual(["aperiodic 1/2"]);

        setTilingSearch("aperiodic");
        expect(tilingLabels()).toEqual(["Spectre", "Penrose"]);
        handle.dispose();
    });

    it("removes selected tilings from the persistent chip row", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        setTilingSearch("Penrose");
        expect(tilingLabels()).toEqual(["Penrose"]);
        removeSelectedChip("Square");

        expect(selectedChipLabels()).not.toContain("Square");
        expect(summaryText()).toBe("4 / 6 selected · Regular 1 · Mixed 2 · Aperiodic 1");
        setTilingSearch("");
        expect(checkedTilingLabels()).toEqual(["Hex", "Kagome", "Periodic Face", "Spectre"]);
        expect(activePresetLabels()).toEqual([]);
        handle.dispose();
    });

    it("shows an empty state when no tilings match the search", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        setTilingSearch("not-a-tiling");

        expect(document.querySelector(".compare-tilings-empty")?.textContent).toBe(
            "No tilings match this search.",
        );
        expect(tilingLabels()).toEqual([]);
        expect(summaryText()).toBe("5 / 6 selected · Regular 2 · Mixed 2 · Aperiodic 1");
        handle.dispose();
    });

    it("applies tiling presets and updates the family summary", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        clickPreset("Regular");
        expect(checkedTilingLabels()).toEqual(["Square", "Hex"]);
        expect(summaryText()).toBe("2 / 6 selected · Regular 2");
        expect(activePresetLabels()).toEqual(["Regular"]);
        expect(familyHeaderTexts()).toEqual([
            "regular 2/2",
            "mixed 0/1",
            "periodic 0/1",
            "aperiodic 0/2",
        ]);

        clickPreset("Mixed");
        expect(checkedTilingLabels()).toEqual(["Kagome", "Periodic Face"]);
        expect(summaryText()).toBe("2 / 6 selected · Mixed 2");
        expect(activePresetLabels()).toEqual(["Mixed"]);

        clickPreset("Aperiodic");
        expect(checkedTilingLabels()).toEqual(["Spectre", "Penrose"]);
        expect(summaryText()).toBe("2 / 6 selected · Aperiodic 2");
        expect(activePresetLabels()).toEqual(["Aperiodic"]);

        clickPreset("All");
        expect(checkedTilingLabels()).toEqual([
            "Square",
            "Hex",
            "Kagome",
            "Periodic Face",
            "Spectre",
            "Penrose",
        ]);
        expect(summaryText()).toBe("6 / 6 selected · Regular 2 · Mixed 2 · Aperiodic 2");
        expect(activePresetLabels()).toEqual(["All"]);

        clickPreset("None");
        expect(checkedTilingLabels()).toEqual([]);
        expect(summaryText()).toBe("0 / 6 selected");
        expect(activePresetLabels()).toEqual(["None"]);

        clickPreset("Representative");
        expect(checkedTilingLabels()).toEqual([
            "Square",
            "Hex",
            "Kagome",
            "Periodic Face",
            "Spectre",
        ]);
        expect(summaryText()).toBe("5 / 6 selected · Regular 2 · Mixed 2 · Aperiodic 1");
        expect(activePresetLabels()).toEqual(["Representative"]);
        handle.dispose();
    });

    it("caps new wall selections on narrow screens and explains the limit", async () => {
        const originalWidth = window.innerWidth;
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 480 });
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        try {
            clickPreset("All");
            expect(checkedTilingLabels()).toHaveLength(4);
            expect(disabledTilingLabels()).toEqual(["Spectre", "Penrose"]);
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "supports up to 4 tilings",
            );
            expect(
                document.querySelector<HTMLInputElement>(".compare-tiling input:disabled")?.title,
            ).toContain("supports up to 4 tilings");
        } finally {
            handle.dispose();
            Object.defineProperty(window, "innerWidth", {
                configurable: true,
                value: originalWidth,
            });
        }
    });

    it("prevents a seventh tiling before sending a filmstrip request", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const sourceData = bootstrapData();
        const square = sourceData.topology_catalog[0]!;
        const triangle = {
            ...square,
            tiling_family: "Triangle",
            label: "Triangle",
            picker_order: 99,
            geometry_keys: { edge: "triangle" },
        };
        const data: AppBootstrapData = {
            ...sourceData,
            topology_catalog: [...sourceData.topology_catalog, triangle],
        };
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: data,
        });

        clickPreset("All");
        expect(checkedTilingLabels()).toHaveLength(6);
        expect(disabledTilingLabels()).toEqual(["Triangle"]);
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
            "supports up to 6 tilings",
        );

        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        expect(requestFilmstrip.mock.calls[0]?.[0]?.geometries).toHaveLength(6);
        await vi.waitFor(() => {
            expect(
                document.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.disabled,
            ).toBe(true);
        });
        document.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.click();
        expect(requestFilmstrip).toHaveBeenCalledTimes(1);
        handle.dispose();
    });

    it("clears the active preset when the selection becomes custom", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        clickPreset("Regular");
        expect(activePresetLabels()).toEqual(["Regular"]);

        document.querySelector<HTMLInputElement>(".compare-tiling input:checked")?.click();

        expect(summaryText()).toBe("1 / 6 selected · Regular 1");
        expect(activePresetLabels()).toEqual([]);
        expect(familyHeaderTexts()).toEqual([
            "regular 1/2",
            "mixed 0/1",
            "periodic 0/1",
            "aperiodic 0/2",
        ]);
        handle.dispose();
    });

    it("runs with selected tilings hidden by the current search", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend, compareSeed } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        clickPreset("Regular");
        setTilingSearch("Penrose");
        expect(tilingLabels()).toEqual(["Penrose"]);

        clickRunAnalysis();
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1));
        expect(compareSeed.mock.calls.at(0)?.[0]?.geometries).toEqual(["square", "hex"]);
        handle.dispose();
    });

    it("leads with the side-by-side and demotes the analysis below it", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        await vi.waitFor(() => {
            expect(
                document.querySelector<HTMLElement>(".compare-setup-strip")?.textContent,
            ).toContain("Conway");
        });
        const setupStrip = document.querySelector<HTMLElement>(".compare-setup-strip");
        expect(setupStrip?.textContent).toContain("Seed");
        expect(setupStrip?.textContent).toContain("Rule");
        expect(setupStrip?.textContent).toContain("Tilings");
        expect(setupStrip?.textContent).toContain("Run comparison");
        expect(setupStrip?.closest(".compare-wall-workspace")).not.toBeNull();
        expect(setupStrip?.closest(".compare-setup-sidebar")).toBeNull();
        expect(setupStrip?.querySelectorAll(".compare-setup-status")).toHaveLength(1);
        expect(setupStrip?.querySelectorAll(".compare-setup-action")).toHaveLength(2);
        expect(setupStrip?.querySelector(".compare-setup-state")?.textContent).toBe("Not run");
        const explainer = document.querySelector<HTMLElement>(".compare-explainer");
        expect(explainer?.textContent).toContain("Same seed");
        expect(explainer?.textContent).toContain("Same rule");
        expect(explainer?.textContent).toContain("Different tilings");

        const runButtons = [...document.querySelectorAll<HTMLButtonElement>(".compare-run")];
        const play = runButtons.find((b) => b.textContent === "Run comparison");
        const run = runButtons.find((b) => b.textContent === "Run analysis");

        // Run comparison is the primary wall action; Run analysis is secondary.
        expect(play?.classList.contains("compare-run-secondary")).toBe(false);
        expect(run?.classList.contains("compare-run-secondary")).toBe(true);

        // The Run analysis button and the results live together inside the
        // analysis body, on the stage-wide overlay rather than the inspector.
        const analysis = document.querySelector(".compare-analysis");
        const filmstrip = document.querySelector(".compare-filmstrip-area");
        expect(filmstrip).not.toBeNull();
        expect(analysis).not.toBeNull();
        expect(analysis!.contains(run ?? null)).toBe(true);
        expect(analysis!.querySelector(".compare-results")).not.toBeNull();

        // Each capability is owned by the workspace region that renders it.
        const saved = document.querySelector(".compare-saved");
        expect(saved).not.toBeNull();
        expect(filmstrip?.closest(".compare-board-wall")).not.toBeNull();
        expect(analysis?.closest(".compare-analysis-overlay")).not.toBeNull();
        expect(saved?.closest(".compare-setup-sidebar")).not.toBeNull();
        handle.dispose();
    });

    it("keeps Rule canonical in the toolbar and Seed canonical in Setup", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend, compareSeed } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        await vi.waitFor(() =>
            expect(document.querySelectorAll('select[aria-label="Comparison rule"]')).toHaveLength(
                1,
            ),
        );
        const seedSummary = document.querySelector<HTMLButtonElement>(".compare-seed-summary");
        const seedSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison seed"]',
        );
        const ruleSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison rule"]',
        );
        if (!seedSummary || !seedSelect || !ruleSelect) {
            throw new Error("missing canonical setup controls");
        }

        expect(seedSelect.closest(".compare-config-panel-setup")).not.toBeNull();
        expect(ruleSelect.closest(".compare-setup-strip")).not.toBeNull();
        expect(seedSummary.textContent).toContain("Bits");
        seedSummary.click();
        expect(document.querySelector(".compare-config-sheet")?.classList.contains("is-open")).toBe(
            true,
        );
        expect(document.querySelector<HTMLElement>("#compare-config-panel-setup")?.hidden).toBe(
            false,
        );
        expect(document.activeElement).toBe(seedSelect);

        seedSelect.value = "glider";
        seedSelect.dispatchEvent(new Event("change"));
        expect(seedSummary.textContent).toContain("glider");
        ruleSelect.value = "wireworld";
        ruleSelect.dispatchEvent(new Event("change"));

        const analysisRun = [...document.querySelectorAll<HTMLButtonElement>(".compare-run")].find(
            (button) => button.textContent === "Run analysis",
        );
        analysisRun?.click();
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1));
        expect(compareSeed.mock.calls.at(0)?.[0]).toMatchObject({
            pattern: "glider",
            rule: "wireworld",
            geometries: ["square", "hex", "kagome", "periodic-face", "spectre"],
        });
        handle.dispose();
    });

    it("restores a valid bit seed when the setup strip leaves an empty named shape", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        await handle.applyRunConfig({
            seed: "",
            rule: "conway",
            traversal: "bfs",
            frames: 12,
            grid_size: 16,
            geometries: ["square", "hex"],
            pattern: "r-pentomino",
        });

        const seedSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison seed"]',
        );
        if (!seedSelect) {
            throw new Error("missing comparison seed select");
        }
        seedSelect.value = "";
        seedSelect.dispatchEvent(new Event("change", { bubbles: true }));

        expect(
            document.querySelector<HTMLInputElement>('input.compare-field[type="text"]')?.value,
        ).toBe("01100 11000 01000");
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        expect(requestFilmstrip.mock.calls[0]?.[0]).toMatchObject({
            seed: "01100 11000 01000",
        });
        expect(requestFilmstrip.mock.calls[0]?.[0]?.pattern).toBeUndefined();
        handle.dispose();
    });

    it("uses setup tabs and opens analysis as a stage overlay", async () => {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend, compareSeed } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        await vi.waitFor(() => {
            expect(
                document.querySelector<HTMLElement>(".compare-setup-strip")?.textContent,
            ).toContain("Conway");
        });

        // The config sheet now opens on demand rather than on mount.
        document
            .querySelector<HTMLButtonElement>('.compare-dock-icon[aria-label="Configure the run"]')
            ?.click();
        const sheet = document.querySelector<HTMLElement>(".compare-config-sheet");
        expect(sheet?.classList.contains("is-open")).toBe(true);
        expect(document.querySelector<HTMLElement>("#compare-config-panel-setup")?.hidden).toBe(
            false,
        );
        expect(sheet?.textContent).not.toContain("Run comparison");
        expect(
            document.querySelector(".compare-setup-strip")?.closest(".compare-wall-workspace"),
        ).not.toBeNull();

        // The sheet's remaining tabs still work; analysis is no longer among them.
        document.querySelector<HTMLButtonElement>("#compare-config-tab-help")?.click();
        const helpPanel = document.querySelector<HTMLElement>("#compare-config-panel-help");
        expect(helpPanel?.hidden).toBe(false);
        expect(helpPanel?.textContent).toContain("Same seed");
        expect(helpPanel?.textContent).toContain("Different tilings");
        expect(document.querySelector("#compare-config-tab-analysis")).toBeNull();

        // Analysis opens on its own stage-wide overlay, not in the inspector.
        const overlay = document.querySelector<HTMLElement>(".compare-analysis-overlay");
        expect(overlay?.hidden).toBe(true);
        document.querySelector<HTMLButtonElement>(".compare-analysis-open")?.click();
        expect(overlay?.hidden).toBe(false);
        expect(overlay?.querySelector(".compare-analysis")).not.toBeNull();
        document.querySelector<HTMLButtonElement>(".compare-run-secondary")?.click();
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1));
        handle.dispose();
    });

    it("renders one connected tabset with roving focus and linked tabpanels", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        document
            .querySelector<HTMLButtonElement>('.compare-dock-icon[aria-label="Configure the run"]')
            ?.click();

        const tablist = document.querySelector<HTMLElement>(".compare-config-tabs");
        const tabs = [...document.querySelectorAll<HTMLButtonElement>(".compare-config-tab")];
        expect(tablist?.getAttribute("role")).toBe("tablist");
        expect(tablist?.getAttribute("aria-orientation")).toBe("horizontal");
        expect(tabs.map((tab) => tab.textContent)).toEqual(["Setup", "Tilings", "Help", "Saved"]);
        expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
            "true",
            "false",
            "false",
            "false",
        ]);
        expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1, -1]);
        expect(tabs[0]?.classList.contains("is-active")).toBe(true);

        tabs[0]?.focus();
        tabs[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        expect(document.activeElement).toBe(tabs[1]);
        expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
        expect(document.querySelector<HTMLElement>("#compare-config-panel-tilings")?.hidden).toBe(
            false,
        );

        tabs[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
        expect(document.activeElement).toBe(tabs[3]);
        expect(document.querySelector<HTMLElement>("#compare-config-panel-saved")?.hidden).toBe(
            false,
        );
        tabs[3]?.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
        expect(document.activeElement).toBe(tabs[0]);
        tabs[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        expect(document.activeElement).toBe(tabs[3]);

        for (const tab of tabs) {
            const panel = document.getElementById(tab.getAttribute("aria-controls") ?? "");
            expect(panel?.getAttribute("role")).toBe("tabpanel");
            expect(panel?.getAttribute("aria-labelledby")).toBe(tab.id);
        }
        handle.dispose();
    });

    it("keeps tiling-specific rules out of the comparison wall", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        await vi.waitFor(() => {
            expect(
                document.querySelectorAll(".compare-setup-select option").length,
            ).toBeGreaterThan(0);
        });
        const ruleValues = [...document.querySelectorAll<HTMLOptionElement>("select option")].map(
            (option) => option.value,
        );
        expect(ruleValues).toContain("wireworld");
        expect(ruleValues).not.toContain("kagome-life");
        expect(disabledTilingLabels()).toEqual([]);
        handle.dispose();
    });

    it("keeps default filmstrip tilings when the active Lab rule is too narrow", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripRequests: FilmstripRequest[] = [];
        const requestFilmstrip: SimulationBackend["requestFilmstrip"] = async (request) => {
            filmstripRequests.push(request);
            return twoBoardFilmstrip();
        };
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
            getInitialRuleName: () => "kagome-life",
        });

        await handle.runDefaultFilmstrip({
            seed: "",
            rule: "conway",
            traversal: "bfs",
            frames: 12,
            grid_size: 8,
            geometries: ["square", "hex"],
            pattern: "r-pentomino",
        });

        expect(filmstripRequests).toHaveLength(1);
        expect(filmstripRequests[0]?.rule).toBe("conway");
        expect(filmstripRequests[0]?.geometries).toEqual(["square", "hex"]);
        expect(checkedTilingLabels()).toEqual(["Square", "Hex"]);
        expect(summaryText()).toBe("2 / 6 selected · Regular 2");
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        // An untouched wall preselects no board, so the inspector shows the
        // general explainer rather than a phantom "focused board".
        expect(document.querySelector(".compare-explainer-body")?.textContent).toContain(
            "Same seed",
        );
        handle.dispose();
    });

    it("keeps wall-generation and analysis-step limits truthful", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend, compareSeed } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const field = (label: string): HTMLInputElement => {
            const labelNode = [
                ...document.querySelectorAll<HTMLLabelElement>(".compare-form label"),
            ].find((candidate) => candidate.querySelector("span")?.textContent === label);
            const input = labelNode?.querySelector<HTMLInputElement>("input");
            if (!input) throw new Error(`missing ${label} field`);
            return input;
        };
        const wallGenerations = field("Wall generations");
        const analysisSteps = field("Analysis steps");
        const gridSize = field("Grid size");
        const bitSeed = document.querySelector<HTMLInputElement>(
            ".compare-seedbits input.compare-field",
        );
        const wallRun = document.querySelector<HTMLButtonElement>(".compare-setup-run");
        const analysisRun = [...document.querySelectorAll<HTMLButtonElement>(".compare-run")].find(
            (button) => button.textContent === "Run analysis",
        );
        if (!bitSeed || !wallRun || !analysisRun) throw new Error("missing compare controls");

        expect(wallGenerations.max).toBe("240");
        expect(analysisSteps.max).toBe("500");
        expect(gridSize.max).toBe("64");
        expect(bitSeed.maxLength).toBe(4096);

        wallGenerations.value = "241";
        wallGenerations.dispatchEvent(new Event("input", { bubbles: true }));
        expect(wallRun.disabled).toBe(true);
        expect(wallRun.title).toContain("1 to 240");
        expect(analysisRun.disabled).toBe(false);

        wallGenerations.value = "240";
        wallGenerations.dispatchEvent(new Event("input", { bubbles: true }));
        analysisSteps.value = "501";
        analysisSteps.dispatchEvent(new Event("input", { bubbles: true }));
        expect(wallRun.disabled).toBe(false);
        expect(analysisRun.disabled).toBe(true);
        expect(analysisRun.title).toContain("1 to 500");

        analysisSteps.value = "500";
        analysisSteps.dispatchEvent(new Event("input", { bubbles: true }));
        gridSize.value = "65";
        gridSize.dispatchEvent(new Event("input", { bubbles: true }));
        expect(wallRun.disabled).toBe(true);
        expect(analysisRun.disabled).toBe(true);
        expect(wallRun.title).toContain("2 to 64");

        gridSize.value = "64";
        gridSize.dispatchEvent(new Event("input", { bubbles: true }));
        wallRun.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "Filmstrip ready",
            ),
        );
        expect(requestFilmstrip.mock.calls[0]?.[0]).toMatchObject({ frames: 240, grid_size: 64 });

        analysisRun.click();
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1));
        expect(compareSeed.mock.calls[0]?.[0]).toMatchObject({ steps: 500, grid_size: 64 });
        handle.dispose();
    });

    it("renders a seed pad wired to the seed field", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        expect(document.querySelector(".compare-seedpad")).not.toBeNull();
        const seedField = document.querySelector<HTMLInputElement>(
            'input.compare-field[type="text"]',
        );
        const before = seedField?.value;
        const offCell = document.querySelector<HTMLButtonElement>(
            ".compare-seedpad-cell:not(.is-on)",
        );
        const row = offCell?.getAttribute("data-row");
        const col = offCell?.getAttribute("data-col");
        offCell?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        expect(seedField?.value).not.toBe(before);
        // the pad re-renders, so re-query the same position
        const painted = document.querySelector<HTMLButtonElement>(
            `.compare-seedpad-cell[data-row="${row}"][data-col="${col}"]`,
        );
        expect(painted?.classList.contains("is-on")).toBe(true);
        handle.dispose();
    });

    it("shape mode sends a pattern and hides the bit pad", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend, compareSeed } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });

        const shapeSelect = [
            ...document.querySelectorAll<HTMLSelectElement>("select.compare-field"),
        ].find((select) => [...select.options].some((option) => option.value === "glider"));
        if (!shapeSelect) {
            throw new Error("missing shape select");
        }
        shapeSelect.value = "glider";
        shapeSelect.dispatchEvent(new Event("change", { bubbles: true }));

        const padBlock = document.querySelector<HTMLElement>(".compare-seedpad-block");
        expect(padBlock?.style.display).toBe("none");

        clickRunAnalysis();
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1));
        expect(compareSeed.mock.calls.at(0)?.[0]?.pattern).toBe("glider");
        handle.dispose();
    });

    it("copies a shareable run link for the current workspace setup", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const writeText = vi.fn(async (_text: string) => {});
        vi.stubGlobal("navigator", { clipboard: { writeText } });
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        const copyRunButton = document.querySelector<HTMLButtonElement>(
            '.compare-dock-icon[aria-label="Copy run link"]',
        );
        copyRunButton?.click();

        await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
        const copiedUrl = String(writeText.mock.calls.at(0)?.[0] ?? "");
        expect(copiedUrl).toContain("#/compare&run=v1.");
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toBe(
            "Copied run link.",
        );

        vi.unstubAllGlobals();
        handle.dispose();
    });

    it("persists saved runs and tiling sets across remounts", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const first = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        clickPreset("Regular");

        const runNameInput = document.querySelector<HTMLInputElement>(
            'input[aria-label="Saved run name"]',
        );
        const tilingSetNameInput = document.querySelector<HTMLInputElement>(
            'input[aria-label="Saved tiling set name"]',
        );
        if (!runNameInput || !tilingSetNameInput) {
            throw new Error("missing saved compare controls");
        }
        runNameInput.value = "Regular run";
        tilingSetNameInput.value = "Regular pair";
        clickButton("Save run");
        clickButton("Save set");
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toBe(
            'Saved tiling set "Regular pair".',
        );

        first.dispose();
        document.body.innerHTML = "";
        const second = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        clickPreset("None");
        expect(checkedTilingLabels()).toEqual([]);

        clickButton("Load set");
        expect(checkedTilingLabels()).toEqual(["Square", "Hex"]);
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toBe(
            'Loaded tiling set "Regular pair".',
        );

        clickPreset("None");
        clickButton("Load run");
        await vi.waitFor(() => {
            expect(checkedTilingLabels()).toEqual(["Square", "Hex"]);
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toBe(
                "Loaded run link — 2 tilings ready.",
            );
        });
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1), {
            timeout: 1_000,
        });
        second.dispose();
    });

    it("opens and closes the configuration sheet from the dock gear", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        const sheet = () => document.querySelector<HTMLElement>(".compare-config-sheet");
        const gear = () =>
            document.querySelector<HTMLButtonElement>(
                '.compare-dock-icon[aria-label="Configure the run"]',
            );
        // The setup sheet starts collapsed; the gear opens it, the gear or the
        // close button collapses it again.
        expect(sheet()?.classList.contains("is-open")).toBe(false);
        expect(sheet()?.hasAttribute("inert")).toBe(true);

        gear()?.click();
        expect(sheet()?.classList.contains("is-open")).toBe(true);
        expect(sheet()?.hasAttribute("inert")).toBe(false);

        gear()?.click();
        expect(sheet()?.classList.contains("is-open")).toBe(false);
        expect(sheet()?.hasAttribute("inert")).toBe(true);

        gear()?.click();
        expect(sheet()?.classList.contains("is-open")).toBe(true);
        document.querySelector<HTMLButtonElement>(".compare-config-sheet-close")?.click();
        expect(sheet()?.classList.contains("is-open")).toBe(false);
        expect(sheet()?.hasAttribute("inert")).toBe(true);
        handle.dispose();
    });

    it("executes shell config commands without toggling the setup drawer", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        const sheet = document.querySelector<HTMLElement>(".compare-config-sheet");
        const panel = (tab: string) =>
            document.querySelector<HTMLElement>(`#compare-config-panel-${tab}`);

        handle.executeMenuCommand({ type: "open-config", tab: "tilings" });
        expect(sheet?.classList.contains("is-open")).toBe(true);
        expect(panel("tilings")?.hidden).toBe(false);

        handle.executeMenuCommand({ type: "focus-rule" });
        expect(sheet?.classList.contains("is-open")).toBe(true);
        expect(panel("setup")?.hidden).toBe(false);
        expect(document.activeElement).toBe(
            document.querySelector<HTMLSelectElement>('[aria-label="Comparison rule"]'),
        );

        handle.executeMenuCommand({ type: "open-config", tab: "saved" });
        expect(sheet?.classList.contains("is-open")).toBe(true);
        expect(panel("saved")?.hidden).toBe(false);

        handle.executeMenuCommand({ type: "open-config", tab: "help" });
        expect(sheet?.classList.contains("is-open")).toBe(true);
        expect(panel("help")?.hidden).toBe(false);
        handle.dispose();
    });

    it("lands with both drawers closed on desktop so the wall fills the stage", async () => {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip: async () => twoBoardFilmstrip() },
            bootstrapData: bootstrapData(),
        });
        const setup = document.querySelector<HTMLElement>(".compare-setup-sidebar");
        const inspector = document.querySelector<HTMLElement>(".compare-inspector");
        expect(setup?.classList.contains("is-open")).toBe(false);
        expect(inspector?.classList.contains("is-open")).toBe(false);

        // On a wide layout the two drawers can coexist -- exclusivity is a
        // narrow-only concession -- so opening both leaves both open.
        document
            .querySelector<HTMLButtonElement>('.compare-dock-icon[aria-label="Configure the run"]')
            ?.click();
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() =>
            expect(
                document.querySelector<HTMLButtonElement>(
                    '.compare-dock-icon[aria-label="Inspect selected board"]',
                )?.disabled,
            ).toBe(false),
        );
        document
            .querySelector<HTMLButtonElement>(
                '.compare-dock-icon[aria-label="Inspect selected board"]',
            )
            ?.click();
        expect(setup?.classList.contains("is-open")).toBe(true);
        expect(inspector?.classList.contains("is-open")).toBe(true);
        handle.dispose();
    });

    it("uses exclusive keyboard-accessible setup and inspector drawers below 960 px", async () => {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 800 });
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip: async () => twoBoardFilmstrip() },
            bootstrapData: bootstrapData(),
        });
        const setup = document.querySelector<HTMLElement>(".compare-setup-sidebar");
        const inspector = document.querySelector<HTMLElement>(".compare-inspector");
        const setupToggle = document.querySelector<HTMLButtonElement>(
            '.compare-dock-icon[aria-label="Configure the run"]',
        );
        const inspectorToggle = document.querySelector<HTMLButtonElement>(
            '.compare-dock-icon[aria-label="Inspect selected board"]',
        );
        expect(setup?.classList.contains("is-open")).toBe(false);
        expect(inspector?.classList.contains("is-open")).toBe(false);

        setupToggle?.focus();
        setupToggle?.click();
        expect(setup?.classList.contains("is-open")).toBe(true);
        expect(setupToggle?.getAttribute("aria-expanded")).toBe("true");
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(inspectorToggle?.disabled).toBe(false));

        inspectorToggle?.focus();
        inspectorToggle?.click();
        expect(setup?.classList.contains("is-open")).toBe(false);
        expect(inspector?.classList.contains("is-open")).toBe(true);
        document.querySelector<HTMLButtonElement>(".compare-inspector-close")?.click();
        expect(document.activeElement).toBe(inspectorToggle);
        handle.dispose();
    });

    it("opens the tiling checklist with search focused from the dock's ⊞ button", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            backend,
            bootstrapData: bootstrapData(),
        });
        handle.open();

        document.querySelector<HTMLButtonElement>(".compare-tilings-open")?.click();

        expect(document.querySelector(".compare-config-sheet")?.classList.contains("is-open")).toBe(
            true,
        );
        expect(document.querySelector<HTMLElement>("#compare-config-panel-tilings")?.hidden).toBe(
            false,
        );
        expect(
            document
                .querySelector<HTMLButtonElement>("#compare-config-tab-tilings")
                ?.classList.contains("is-active"),
        ).toBe(true);
        expect(document.activeElement?.className).toContain("compare-tilings-search");
        handle.dispose();
    });

    it("opens the tiling tab from the setup strip Tilings item", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            backend,
            bootstrapData: bootstrapData(),
        });
        handle.open();

        document
            .querySelector<HTMLButtonElement>(
                '.compare-setup-action[aria-label="Choose tilings on the wall"]',
            )
            ?.click();

        expect(document.querySelector(".compare-config-sheet")?.classList.contains("is-open")).toBe(
            true,
        );
        expect(document.querySelector<HTMLElement>("#compare-config-panel-tilings")?.hidden).toBe(
            false,
        );
        expect(document.activeElement?.className).toContain("compare-tilings-search");
        handle.dispose();
    });

    it("shows a 'preview too large' note instead of a preview for oversized tilings", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const oversized = comparisonResult();
        const oversizedRow = oversized.results[0];
        if (!oversizedRow) {
            throw new Error("missing result row");
        }
        oversizedRow.cell_count = 50000;
        const { backend } = fakeBackend();
        const wideBackend: SimulationBackend = { ...backend, compareSeed: async () => oversized };
        const handle = mountComparePanel({
            openOnMount: true,
            backend: wideBackend,
            bootstrapData: bootstrapData(),
        });
        clickRunAnalysis();

        await vi.waitFor(() => {
            expect(document.querySelector(".compare-row-actions")).not.toBeNull();
        });
        const note = document.querySelector<HTMLElement>(".compare-row-note");
        expect(note?.textContent).toBe("preview too large");
        expect(note?.getAttribute("title")).toContain("50,000");
        const previewButton = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-link"),
        ].find((button) => button.textContent?.includes("preview"));
        expect(previewButton).toBeUndefined();
        handle.dispose();
    });
});
