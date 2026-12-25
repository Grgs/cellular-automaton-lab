import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    fakeBackend,
    twoBoardFilmstrip,
    fourBoardFilmstrip,
    deferred,
    clickPreset,
    checkedTilingLabels,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type { FilmstripRequest, SeedFilmstripResult } from "../types/domain.js";
import type { SimulationBackend } from "../types/backend.js";

describe("comparison wall runs", () => {
    useComparePanelEnvironment();

    it("runs the filmstrip from the setup strip primary action", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });

        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();

        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        const setupRun = document.querySelector<HTMLButtonElement>(".compare-setup-run");
        await vi.waitFor(() => expect(setupRun?.textContent).toBe("Up to date"));
        expect(setupRun?.disabled).toBe(true);
        handle.dispose();
    });

    it("auto-runs only the latest configuration after 400 ms", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const seedField = document.querySelector<HTMLInputElement>(
            'input.compare-field[type="text"]',
        );
        if (!seedField) throw new Error("missing seed field");

        for (const seed of ["1", "10", "10101"]) {
            seedField.value = seed;
            seedField.dispatchEvent(new Event("input", { bubbles: true }));
        }
        expect(requestFilmstrip).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1), {
            timeout: 1_000,
        });
        expect(requestFilmstrip.mock.calls[0]?.[0]?.seed).toBe("10101");
        handle.dispose();
    });

    it("shows invalid auto-run configuration inline without issuing a request", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const gridSize = [...document.querySelectorAll<HTMLLabelElement>(".compare-form label")]
            .find((label) => label.textContent?.includes("Grid size"))
            ?.querySelector("input");
        if (!gridSize) throw new Error("missing grid size field");
        gridSize.value = "0";
        gridSize.dispatchEvent(new Event("input", { bubbles: true }));

        await new Promise((resolve) => window.setTimeout(resolve, 500));
        expect(requestFilmstrip).not.toHaveBeenCalled();
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
            "Grid size must be an integer",
        );
        handle.dispose();
    });

    it("only highlights the setup run action when the wall is stale", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const setupRun = document.querySelector<HTMLButtonElement>(".compare-setup-run");
        setupRun?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        await vi.waitFor(() => expect(setupRun?.textContent).toBe("Up to date"));
        expect(setupRun?.classList.contains("is-current")).toBe(true);
        expect(setupRun?.disabled).toBe(true);

        const seedField = document.querySelector<HTMLInputElement>(
            'input.compare-field[type="text"]',
        );
        seedField!.value = "10101";
        seedField!.dispatchEvent(new Event("input", { bubbles: true }));

        expect(setupRun?.textContent).toBe("Update now");
        expect(setupRun?.classList.contains("is-stale")).toBe(true);
        expect(setupRun?.disabled).toBe(false);
        expect(document.querySelector(".compare-setup-state")?.textContent).toBe("Update queued");
        setupRun?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        await vi.waitFor(() => expect(setupRun?.textContent).toBe("Up to date"));
        handle.dispose();
    });

    it("applies a change to the next filmstrip request", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (request: FilmstripRequest) => ({
            ...twoBoardFilmstrip(),
            rule_name: request.rule ?? "conway",
        }));
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const applyButton = document.querySelector<HTMLButtonElement>(".compare-setup-run");
        applyButton?.click();
        await vi.waitFor(() => expect(applyButton?.textContent).toBe("Up to date"));

        const ruleSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison rule"]',
        );
        if (!ruleSelect) {
            throw new Error("missing comparison rule select");
        }
        ruleSelect.value = "highlife";
        ruleSelect.dispatchEvent(new Event("change", { bubbles: true }));

        expect(applyButton?.textContent).toBe("Update now");
        expect(document.querySelector(".compare-setup-state")?.textContent).toBe("Update queued");
        applyButton?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        expect(requestFilmstrip.mock.calls[1]?.[0]?.rule).toBe("highlife");
        await vi.waitFor(() => expect(applyButton?.textContent).toBe("Up to date"));
        handle.dispose();
    });

    it("renders a compact add control without counting it as a board tile", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async () => fourBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });

        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();

        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(4);
        });
        expect(document.querySelector(".compare-filmstrip-add")).not.toBeNull();
        expect(document.querySelectorAll(".compare-filmstrip-label")).toHaveLength(4);
        expect(document.querySelectorAll(".compare-filmstrip-count")).toHaveLength(4);
        handle.dispose();
    });

    it("shows building and updating states while filmstrip requests are in flight", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const resolvers: Array<(filmstrip: SeedFilmstripResult) => void> = [];
        const requestFilmstrip = vi.fn(
            () =>
                new Promise<SeedFilmstripResult>((resolve) => {
                    resolvers.push(resolve);
                }),
        );
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const run = document.querySelector<HTMLButtonElement>(".compare-setup-run");
        run?.click();
        expect(run?.textContent).toBe("Running…");

        await vi.waitFor(() => {
            expect(document.querySelector<HTMLElement>(".compare-wall-loading")?.hidden).toBe(
                false,
            );
        });
        expect(document.querySelector(".compare-wall-loading")?.textContent).toContain(
            "Building comparison...",
        );

        resolvers.shift()?.(twoBoardFilmstrip());
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
            expect(document.querySelector<HTMLElement>(".compare-wall-loading")?.hidden).toBe(true);
        });

        const seedField = document.querySelector<HTMLInputElement>(
            'input.compare-field[type="text"]',
        );
        seedField!.value = "1110";
        seedField!.dispatchEvent(new Event("input", { bubbles: true }));
        expect(run?.textContent).toBe("Update now");
        run?.click();
        expect(run?.textContent).toBe("Updating…");
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-wall-loading")?.textContent).toContain(
                "Updating comparison...",
            );
        });
        expect(document.querySelector<HTMLElement>(".compare-wall-loading")?.hidden).toBe(false);
        resolvers.shift()?.(twoBoardFilmstrip());
        await vi.waitFor(() => {
            expect(document.querySelector<HTMLElement>(".compare-wall-loading")?.hidden).toBe(true);
        });
        handle.dispose();
    });

    it("explains why nothing can run without a tiling", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        clickPreset("None");

        const playSideBySide = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-run"),
        ].find((button) => button.textContent === "Run now");
        expect(playSideBySide?.disabled).toBe(true);
        expect(playSideBySide?.title).toBe("Select at least one tiling to run");
        // The dock's idle play button shares the same gate.
        const dockPlay = document.querySelector<HTMLButtonElement>(
            '.compare-dock .compare-filmstrip-btn[title="Run every selected tiling on a shared clock"]',
        );
        expect(dockPlay?.textContent).toBe("Run comparison");
        expect(dockPlay?.disabled).toBe(true);
        handle.dispose();
    });

    it("reports live filmstrip build failures in the status line", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const failingBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => {
                throw new Error("filmstrip boom");
            },
        };
        const handle = mountComparePanel({
            openOnMount: true,
            backend: failingBackend,
            bootstrapData: bootstrapData(),
        });
        clickPreset("Regular");
        const playSideBySide = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-run"),
        ].find((button) => button.textContent === "Run comparison");
        playSideBySide?.click();

        await vi.waitFor(() => {
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toBe(
                "Error: filmstrip boom",
            );
        });
        // A failed build falls back to the empty-state hero on the stage.
        expect(document.querySelector<HTMLElement>(".compare-stage-hero")?.hidden).toBe(false);
        handle.dispose();
    });

    it("applies a decoded run config without running it", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(backend.requestFilmstrip);
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });

        await handle.applyRunConfig({
            seed: "101",
            rule: "wireworld",
            traversal: "row-major",
            grid_size: 8,
            geometries: ["kagome"],
            pattern: "glider",
        });

        // Rule and seed sit in the bar; Setup holds the other fields and the bits.
        expect(
            document.querySelector<HTMLSelectElement>('select[aria-label="Comparison rule"]')
                ?.value,
        ).toBe("wireworld");
        expect(
            document.querySelector<HTMLSelectElement>('select[aria-label="Comparison seed"]')
                ?.value,
        ).toBe("glider");
        const fields = [
            ...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
                ".compare-form .compare-field, .compare-seedbits .compare-field",
            ),
        ];
        expect(fields.map((field) => field.value)).toEqual(["row-major", "8", "", "101"]);
        expect(checkedTilingLabels()).toEqual(["Kagome"]);
        expect(requestFilmstrip).not.toHaveBeenCalled();
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toBe(
            "Loaded run link — 1 tilings ready.",
        );
        handle.dispose();
    });

    it("takes a tiling-specific rule from a run link where it runs, and explains where not", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend,
            bootstrapData: bootstrapData(),
        });
        const rule = () =>
            document.querySelector<HTMLSelectElement>('select[aria-label="Comparison rule"]')
                ?.value;
        const config = {
            seed: "101",
            rule: "kagome-life",
            traversal: "bfs",
            grid_size: 8,
            geometries: ["square"],
        };

        await handle.applyRunConfig(config);
        expect(rule()).toBe("conway");
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
            'Rule "kagome-life" is tiling-specific or unavailable on the wall; using Conway.',
        );

        await handle.applyRunConfig({ ...config, geometries: ["kagome"] });
        expect(rule()).toBe("kagome-life");
        handle.dispose();
    });

    it("still says what a run link lost once its boards are ready", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        await handle.applyRunConfig({
            seed: "101",
            rule: "no-such-rule",
            traversal: "bfs",
            grid_size: 8,
            geometries: ["square", "hex", "no-such-tiling"],
        });

        await vi.waitFor(() =>
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2),
        );
        const status = document.querySelector<HTMLElement>(".compare-status")?.textContent;
        expect(status).toContain('Rule "no-such-rule" is tiling-specific or unavailable');
        expect(status).toContain("One tiling is not in this version");
        handle.dispose();
    });

    it("returns the transport to idle when a run config replaces an active wall", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "Filmstrip ready",
            ),
        );
        const playButton = document.querySelector<HTMLButtonElement>(
            '.compare-filmstrip-btn[aria-label="Play / pause"]',
        );
        expect(playButton?.textContent).toBe("▶ Play");

        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        expect(document.querySelector(".compare-filmstrip--speaker")).not.toBeNull();
        expect(window.location.hash).toContain("focus=square");

        // Loading a run config hides the wall; the shared clock must unbind
        // with it, or Play silently animates the hidden stale boards. Its
        // focused-board route must also go, or the replacement wall silently
        // reopens the old speaker when its boards attach.
        await handle.applyRunConfig({
            seed: "101",
            rule: "conway",
            traversal: "bfs",
            grid_size: 8,
            geometries: ["square", "hex"],
        });
        expect(playButton?.getAttribute("aria-label")).toBe("Run comparison");
        expect(playButton?.disabled).toBe(false);
        expect(window.location.hash).not.toContain("focus=");

        // The idle action runs the loaded comparison instead of resuming the old wall.
        playButton?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        await vi.waitFor(() =>
            expect(document.querySelector(".compare-filmstrip--speaker")).toBeNull(),
        );
        handle.dispose();
    });

    it("prevents an obsolete filmstrip success and finally handler from replacing a newer run", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const oldRequest = deferred<SeedFilmstripResult>();
        const currentRequest = deferred<SeedFilmstripResult>();
        const requestFilmstrip = vi
            .fn<SimulationBackend["requestFilmstrip"]>()
            .mockImplementationOnce(() => oldRequest.promise)
            .mockImplementationOnce(() => currentRequest.promise);
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });

        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        await handle.applyRunConfig({
            seed: "101",
            rule: "conway",
            traversal: "bfs",
            grid_size: 8,
            geometries: ["hex", "square"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        expect(requestFilmstrip).toHaveBeenCalledTimes(1);

        oldRequest.resolve({ ...twoBoardFilmstrip(), seed: "obsolete" });
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        expect(document.querySelector(".compare-filmstrip-board")).toBeNull();
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
            "Building comparison",
        );
        const seedField = document.querySelector<HTMLInputElement>(
            'input.compare-field[type="text"]',
        );
        expect(seedField?.disabled).toBe(false);

        const current = twoBoardFilmstrip();
        currentRequest.resolve({
            ...current,
            seed: "101",
            tilings: [current.tilings[1]!, current.tilings[0]!],
        });
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "Filmstrip ready",
            ),
        );
        expect(
            [...document.querySelectorAll<HTMLElement>(".compare-filmstrip-label")].map(
                (label) => label.textContent,
            ),
        ).toEqual(["Hex", "Square"]);
        expect(seedField?.disabled).toBe(false);
        handle.dispose();
    });

    it("ignores an obsolete filmstrip rejection while a replacement request remains busy", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const oldRequest = deferred<SeedFilmstripResult>();
        const currentRequest = deferred<SeedFilmstripResult>();
        const requestFilmstrip = vi
            .fn<SimulationBackend["requestFilmstrip"]>()
            .mockImplementationOnce(() => oldRequest.promise)
            .mockImplementationOnce(() => currentRequest.promise);
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        await handle.applyRunConfig({
            seed: "101",
            rule: "conway",
            traversal: "bfs",
            grid_size: 8,
            geometries: ["square", "hex"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        expect(requestFilmstrip).toHaveBeenCalledTimes(1);

        oldRequest.reject(new Error("obsolete failure"));
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        expect(document.querySelector<HTMLElement>(".compare-stale-notice")?.hidden).toBe(true);
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).not.toContain(
            "obsolete failure",
        );
        expect(document.querySelector<HTMLButtonElement>(".compare-setup-run")?.disabled).toBe(
            true,
        );

        currentRequest.resolve(twoBoardFilmstrip());
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "Filmstrip ready",
            ),
        );
        handle.dispose();
    });

    it("keeps the previous wall playable, blocks management, and retries a failed update with the latest setup", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi
            .fn<SimulationBackend["requestFilmstrip"]>()
            .mockResolvedValueOnce(twoBoardFilmstrip())
            .mockRejectedValueOnce(new Error("temporary outage"))
            .mockImplementationOnce(async (request) => ({
                ...twoBoardFilmstrip(),
                seed: request.seed,
            }));
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "Filmstrip ready",
            ),
        );
        document
            .querySelector<HTMLButtonElement>('.compare-filmstrip-btn[aria-label="Play / pause"]')
            ?.click();

        const rule = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison rule"]',
        );
        if (!rule) throw new Error("missing setup rule");
        rule.value = "highlife";
        rule.dispatchEvent(new Event("change", { bubbles: true }));
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-stale-notice")?.hidden).toBe(
                false,
            ),
        );

        const notice = document.querySelector<HTMLElement>(".compare-stale-notice");
        expect(notice?.getAttribute("role")).toBe("alert");
        expect(notice?.textContent).toContain("still showing the previous result");
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        expect(
            document.querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[aria-label="Play / pause"]',
            )?.disabled,
        ).toBe(false);
        for (const control of document.querySelectorAll<HTMLButtonElement>(
            ".compare-filmstrip-add",
        )) {
            expect(control.disabled).toBe(true);
            expect(control.title).toBe("Retry the failed update before editing this wall");
        }

        const setupSeed = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison seed"]',
        );
        if (!setupSeed) throw new Error("missing setup seed");
        setupSeed.value = "glider";
        setupSeed.dispatchEvent(new Event("change", { bubbles: true }));
        document.querySelector<HTMLButtonElement>(".compare-stale-retry")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(3));
        expect(requestFilmstrip.mock.calls.at(2)?.[0]).toMatchObject({
            pattern: "glider",
            rule: "highlife",
        });
        await vi.waitFor(() => expect(notice?.hidden).toBe(true));
        expect(document.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.disabled).toBe(
            false,
        );
        handle.dispose();
    });

    it("lets an unchanged hidden wall request finish but invalidates work on disposal", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const hiddenRequest = deferred<SeedFilmstripResult>();
        const disposedRequest = deferred<SeedFilmstripResult>();
        const requestFilmstrip = vi
            .fn<SimulationBackend["requestFilmstrip"]>()
            .mockImplementationOnce(() => hiddenRequest.promise)
            .mockImplementationOnce(() => disposedRequest.promise);
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        handle.close();
        hiddenRequest.resolve(twoBoardFilmstrip());
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "Filmstrip ready",
            ),
        );
        handle.open();
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);

        const rule = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison rule"]',
        );
        if (!rule) throw new Error("missing setup rule");
        rule.value = "highlife";
        rule.dispatchEvent(new Event("change", { bubbles: true }));
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        handle.dispose();
        disposedRequest.resolve(twoBoardFilmstrip());
        await Promise.resolve();
        expect(document.querySelector(".compare-content")).toBeNull();
    });

    it("keeps the status in step with playback", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip: async () => twoBoardFilmstrip() },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        // The status anchors on "Filmstrip ready" while paused and no longer
        // restates a generation count (the transport owns that).
        const status = () =>
            document.querySelector<HTMLElement>(".compare-status")?.textContent ?? "";
        expect(status()).toContain("Filmstrip ready");
        expect(status()).not.toContain("generations");

        // Starting playback flips the status off the "press play" hint.
        document
            .querySelector<HTMLButtonElement>('.compare-filmstrip-btn[aria-label="Play / pause"]')
            ?.click();
        await vi.waitFor(() => expect(status()).toContain("Playing"));
        handle.dispose();
    });

    it("drives the docked transport with space and arrow keys once a filmstrip is live", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => ({
                rule_name: "conway",
                seed: "111",
                traversal: "bfs",
                frame_count: 2,
                grid_size: 16,
                tilings: [
                    {
                        geometry: "square",
                        tiling_family: "square",
                        family: "regular",
                        cell_count: 100,
                        topology: {} as never,
                        topology_spec: {
                            tiling_family: "square",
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
                    },
                ],
            }),
        };
        const handle = mountComparePanel({
            openOnMount: true,
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
        });
        const playSideBySide = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-run"),
        ].find((button) => button.textContent === "Run comparison");
        playSideBySide?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        const counter = () =>
            document.querySelector<HTMLElement>(".compare-filmstrip-counter")?.textContent;
        expect(counter()).toBe("gen 0");

        const playPauseButton = () =>
            document.querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[title="Play / pause"]',
            );

        // Arrow keys step the shared clock; Space on the wall toggles play/pause.
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
        expect(counter()).toBe("gen 1");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
        expect(counter()).toBe("gen 0");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
        expect(playPauseButton()?.textContent).toBe("⏸ Pause");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
        expect(playPauseButton()?.textContent).toBe("▶ Play");

        // Focused controls keep their native Space behavior instead of starting
        // the wall clock. Custom keyboard widgets that prevent the event also win.
        const routeButton = document.createElement("button");
        document.body.append(routeButton);
        routeButton.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
        expect(playPauseButton()?.textContent).toBe("▶ Play");

        const caption = document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome");
        caption?.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
        expect(playPauseButton()?.textContent).toBe("▶ Play");

        // A button has no use for End, so there it still fast-forwards the wall,
        // except in a side panel, which it scrolls.
        const pressEnd = (target: Element | null): boolean =>
            target!.dispatchEvent(
                new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }),
            );
        expect(pressEnd(document.querySelector("aside button"))).toBe(true);
        expect(counter()).toBe("gen 0");
        expect(pressEnd(playPauseButton())).toBe(false);
        await vi.waitFor(() => expect(counter()).not.toBe("gen 0"));

        handle.dispose();
    });

    it("plays a featured wall chosen in the bar, and says when the wall is your own", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const wallSelect = document.querySelector<HTMLSelectElement>(".compare-featured-select");
        if (!wallSelect) throw new Error("missing featured wall select");
        expect(wallSelect.value).toBe("");

        const lifeWall = [...wallSelect.options].find(
            (option) => option.textContent === "Life is tuned to the square",
        );
        wallSelect.value = lifeWall?.value ?? "";
        wallSelect.dispatchEvent(new Event("change"));

        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalled(), { timeout: 1_000 });
        const request = requestFilmstrip.mock.calls.at(-1)?.[0];
        expect(request?.rule).toBe("conway");
        expect(request?.pattern).toBe("r-pentomino");
        // This catalog lacks two of the wall's tilings, so the wall is not the featured one.
        expect(request?.geometries).toEqual(["square", "hex"]);
        expect(wallSelect.value).toBe("");
        handle.dispose();
    });

    it("runs the WireWorld wall from its wires, and says what to do when a seed has none", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const wallSelect = document.querySelector<HTMLSelectElement>(".compare-featured-select")!;
        const sparks = [...wallSelect.options].find(
            (option) => option.textContent === "Sparks in WireWorld",
        );
        wallSelect.value = sparks?.value ?? "";
        wallSelect.dispatchEvent(new Event("change"));

        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalled(), { timeout: 1_000 });
        const request = requestFilmstrip.mock.calls.at(-1)?.[0];
        expect(request?.rule).toBe("wireworld");
        expect(request?.pattern).toBeUndefined();
        expect(request?.seed).toMatch(/^123+$/);

        const caption = () => document.querySelector(".compare-caption-description")?.textContent;
        expect(caption()).not.toContain("needs wires");
        const seedSelect = document.querySelector<HTMLSelectElement>(
            'select[aria-label="Comparison seed"]',
        )!;
        expect(seedSelect.value).toBe("wire");
        seedSelect.value = "acorn";
        seedSelect.dispatchEvent(new Event("change", { bubbles: true }));
        await vi.waitFor(() => expect(caption()).toContain("WireWorld needs wires"));
        // The seed it sends you to has to exist, and brings the wires back.
        expect(caption()).toContain("Choose Wire as the seed");
        seedSelect.value = "wire";
        seedSelect.dispatchEvent(new Event("change", { bubbles: true }));
        await vi.waitFor(() => expect(caption()).not.toContain("needs wires"));
        await vi.waitFor(() =>
            expect(requestFilmstrip.mock.calls.at(-1)?.[0]).toMatchObject({
                rule: "wireworld",
                seed: request?.seed,
            }),
        );
        expect(requestFilmstrip.mock.calls.at(-1)?.[0].pattern).toBeUndefined();
        handle.dispose();
    });
});
