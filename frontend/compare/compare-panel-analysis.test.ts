import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    comparisonResult,
    fakeBackend,
    twoBoardFilmstrip,
    deferred,
    clickRunAnalysis,
    menuByLabel,
    clickMenuItem,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type { SeedComparisonResult } from "../types/domain.js";
import type { SimulationBackend } from "../types/controller.js";

describe("comparison wall analysis", () => {
    useComparePanelEnvironment();

    it("runs analysis when the overlay opens and reuses the normalized cache", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend, compareSeed } = fakeBackend();
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, compareSeed, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));

        const analysisToggle = () =>
            document.querySelector<HTMLButtonElement>(".compare-analysis-open");
        analysisToggle()?.click(); // open the overlay -> runs analysis
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1), { timeout: 1_000 });
        analysisToggle()?.click(); // close
        analysisToggle()?.click(); // reopen -> served from cache, no new request
        await new Promise((resolve) => window.setTimeout(resolve, 500));

        expect(compareSeed).toHaveBeenCalledTimes(1);
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
            "cached",
        );
        handle.dispose();
    });

    it("contains focus in the analysis dialog and restores its opener", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        const opener = document.querySelector<HTMLButtonElement>(".compare-analysis-open");
        const workspace = document.querySelector<HTMLElement>(".compare-workspace");
        opener?.focus();
        opener?.click();

        const close = document.querySelector<HTMLButtonElement>(".compare-analysis-close");
        const run = document.querySelector<HTMLButtonElement>(".compare-run-secondary");
        expect(workspace?.hasAttribute("inert")).toBe(true);
        expect(document.activeElement).toBe(close);

        run?.focus();
        run?.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
        expect(document.activeElement).toBe(close);
        close?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }),
        );
        expect(document.activeElement).toBe(run);

        const details = document.createElement("details");
        const summary = document.createElement("summary");
        const hiddenAction = document.createElement("button");
        details.append(summary, hiddenAction);
        document.querySelector(".compare-analysis-body")?.append(details);
        close?.focus();
        close?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }),
        );
        expect(document.activeElement).toBe(summary);
        summary.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
        expect(document.activeElement).toBe(close);

        close?.click();
        expect(workspace?.hasAttribute("inert")).toBe(false);
        expect(document.activeElement).toBe(opener);
        handle.dispose();
    });

    it("cancels analysis closed during its debounce without cancelling the wall rebuild", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend, compareSeed } = fakeBackend();
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, compareSeed, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });

        document.querySelector<HTMLButtonElement>(".compare-analysis-open")?.click();
        document.querySelector<HTMLButtonElement>(".compare-analysis-close")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1), {
            timeout: 1_000,
        });
        await new Promise((resolve) => window.setTimeout(resolve, 450));

        expect(compareSeed).not.toHaveBeenCalled();
        handle.dispose();
    });

    it("aborts active analysis on close and does not publish its eventual result", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const analysis = deferred<SeedComparisonResult>();
        let analysisSignal: AbortSignal | undefined;
        const compareSeed = vi.fn<SimulationBackend["compareSeed"]>((_request, options) => {
            analysisSignal = options?.signal;
            return analysis.promise;
        });
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, compareSeed, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        document.querySelector<HTMLButtonElement>(".compare-analysis-open")?.click();
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1), { timeout: 1_000 });

        document.querySelector<HTMLButtonElement>(".compare-analysis-close")?.click();
        expect(analysisSignal?.aborted).toBe(true);
        analysis.resolve(comparisonResult());
        await Promise.resolve();
        await Promise.resolve();

        expect(document.querySelector(".compare-row-actions")).toBeNull();
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).not.toContain(
            "Done",
        );
        handle.dispose();
    });

    it("aborts active analysis when the wall route deactivates", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const analysis = deferred<SeedComparisonResult>();
        let analysisSignal: AbortSignal | undefined;
        const compareSeed = vi.fn<SimulationBackend["compareSeed"]>((_request, options) => {
            analysisSignal = options?.signal;
            return analysis.promise;
        });
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, compareSeed, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        document.querySelector<HTMLButtonElement>(".compare-analysis-open")?.click();
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1), { timeout: 1_000 });

        handle.close();
        expect(analysisSignal?.aborted).toBe(true);
        analysis.resolve(comparisonResult());
        await Promise.resolve();
        expect(document.querySelector(".compare-row-actions")).toBeNull();
        handle.dispose();
    });

    it("runs a comparison and renders the portrait and grid", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend, compareSeed } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        clickRunAnalysis();

        await vi.waitFor(() => {
            expect(compareSeed).toHaveBeenCalledTimes(1);
            expect(document.querySelector(".compare-grid tbody tr")).not.toBeNull();
        });
        expect(document.querySelectorAll(".compare-portrait__line").length).toBeGreaterThan(0);
        const request = compareSeed.mock.calls.at(0)?.[0];
        expect(request?.geometries).toContain("square");
        expect(request?.traversal).toBe("bfs");
        expect(request?.include_states).toBe(true);
        handle.dispose();
    });

    it("renders grouped row actions and opens a share URL from the open menu", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        clickRunAnalysis();

        await vi.waitFor(() => {
            expect(document.querySelector(".compare-row-actions")).not.toBeNull();
        });
        const actions = [
            ...document.querySelectorAll<HTMLElement>(".compare-row-actions .compare-link"),
        ].map((action) => action.textContent);
        expect(actions).toEqual(["Open", "Copy", "▸ preview"]);

        clickMenuItem("Open", "Begin");
        expect(openSpy).toHaveBeenCalledTimes(1);
        const openedUrl = String(openSpy.mock.calls.at(0)?.[0] ?? "");
        expect(openedUrl).toContain("#share=v1.");
        handle.dispose();
    });

    it("closes an open action menu when clicking outside it", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        clickRunAnalysis();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-row-actions")).not.toBeNull();
        });

        const openMenu = menuByLabel("Open");
        openMenu.open = true;
        // A pointerdown elsewhere in the dialog closes the open menu.
        const elsewhere = document.querySelector<HTMLElement>(".compare-run") ?? document.body;
        elsewhere.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        expect(openMenu.open).toBe(false);

        // Opening a second menu closes the first so only one is ever open.
        const copyMenu = menuByLabel("Copy");
        openMenu.open = true;
        copyMenu
            .querySelector("summary")
            ?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        expect(openMenu.open).toBe(false);
        handle.dispose();
    });

    it("copies distinct share links for the begin and end states", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const writeText = vi.fn(async (_text: string) => {});
        vi.stubGlobal("navigator", { clipboard: { writeText } });
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        clickRunAnalysis();

        await vi.waitFor(() => {
            expect(document.querySelector(".compare-row-actions")).not.toBeNull();
        });
        const copyMenu = menuByLabel("Copy");
        const copyItems = [...copyMenu.querySelectorAll(".compare-action-menu-item")].map(
            (item) => item.textContent,
        );
        expect(copyItems).toEqual(["Begin", "End"]);

        clickMenuItem("Copy", "Begin");
        clickMenuItem("Copy", "End");
        await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
        const [beginUrl, endUrl] = writeText.mock.calls.map((call) => String(call[0]));
        expect(beginUrl).toContain("#share=v1.");
        expect(endUrl).toContain("#share=v1.");
        // begin (3 seed cells) and end (2 cells) encode different boards.
        expect(beginUrl).not.toEqual(endUrl);

        vi.unstubAllGlobals();
        handle.dispose();
    });

    it("loads begin/end into the board and closes when onOpenPattern is provided", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
        const onOpenPattern = vi.fn();
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
            onOpenPattern,
        });
        clickRunAnalysis();

        await vi.waitFor(() => {
            expect(document.querySelector(".compare-row-actions")).not.toBeNull();
        });
        const actions = [
            ...document.querySelectorAll<HTMLElement>(".compare-row-actions .compare-link"),
        ].map((action) => action.textContent);
        expect(actions).toEqual(["Open", "Copy", "▸ preview"]);

        clickMenuItem("Open", "Begin");
        expect(onOpenPattern).toHaveBeenCalledTimes(1);
        expect(openSpy).not.toHaveBeenCalled();
        const loaded = onOpenPattern.mock.calls.at(0)?.[0] as { cells_by_id?: unknown };
        expect(loaded?.cells_by_id).toBeDefined();
        // the wall closes after loading in place
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".wall-page")?.hidden).toBe(true),
        );
        handle.dispose();
    });

    it("keeps obsolete analysis resolve and finally handlers from replacing a newer analysis", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const oldAnalysis = deferred<SeedComparisonResult>();
        const currentAnalysis = deferred<SeedComparisonResult>();
        const compareSeed = vi
            .fn<SimulationBackend["compareSeed"]>()
            .mockImplementationOnce(() => oldAnalysis.promise)
            .mockImplementationOnce(() => currentAnalysis.promise);
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, compareSeed },
            bootstrapData: bootstrapData(),
        });
        clickRunAnalysis();
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(1));
        await handle.applyRunConfig({
            seed: "101",
            rule: "wireworld",
            traversal: "bfs",
            frames: 12,
            grid_size: 8,
            geometries: ["square", "hex"],
        });
        clickRunAnalysis();
        expect(compareSeed).toHaveBeenCalledTimes(1);

        oldAnalysis.resolve(comparisonResult());
        await vi.waitFor(() => expect(compareSeed).toHaveBeenCalledTimes(2));
        expect(document.querySelector(".compare-row-actions")).toBeNull();
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
            "Updating analysis for 2 tilings",
        );
        expect(
            document.querySelector<HTMLSelectElement>('select[aria-label="Comparison rule"]')
                ?.disabled,
        ).toBe(false);

        currentAnalysis.resolve({ ...comparisonResult(), rule_name: "wireworld" });
        await vi.waitFor(() =>
            expect(document.querySelector(".compare-row-actions")).not.toBeNull(),
        );
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
            "Done",
        );
        expect(
            document.querySelector<HTMLSelectElement>('select[aria-label="Comparison rule"]')
                ?.disabled,
        ).toBe(false);
        handle.dispose();
    });

    it("expands a row preview into begin/end thumbnails", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        clickRunAnalysis();

        await vi.waitFor(() => {
            expect(document.querySelector(".compare-row-actions")).not.toBeNull();
        });
        const previewButton = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-link"),
        ].find((button) => button.textContent?.includes("preview"));
        expect(previewButton).toBeTruthy();
        previewButton?.click();

        await vi.waitFor(() => {
            // scope to the expanded detail row (the seed-preview strip also renders thumbnails)
            expect(document.querySelectorAll(".compare-detail .compare-thumb")).toHaveLength(2);
        });
        expect(document.querySelectorAll(".compare-detail .compare-thumb-link")).toHaveLength(2);
        const hrefs = [...document.querySelectorAll<HTMLAnchorElement>(".compare-detail a")].map(
            (anchor) => anchor.getAttribute("href") ?? "",
        );
        expect(hrefs).toHaveLength(2);
        expect(hrefs.every((href) => href.includes("#share=v1."))).toBe(true);
        expect(hrefs[0]).not.toEqual(hrefs[1]);
        const labels = [...document.querySelectorAll(".compare-thumb-label")].map(
            (n) => n.textContent,
        );
        expect(labels).toEqual(["Begin", "End"]);

        // toggling again collapses the detail row
        previewButton?.click();
        expect(document.querySelector(".compare-detail")).toBeNull();
        handle.dispose();
    });
});
