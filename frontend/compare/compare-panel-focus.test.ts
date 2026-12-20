import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    fakeBackend,
    twoBoardFilmstrip,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type { SimulationBackend } from "../types/controller.js";

describe("comparison wall focus", () => {
    useComparePanelEnvironment();

    it("renders as a full-page wall, not a dialog", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            backend,
            bootstrapData: bootstrapData(),
            openOnMount: true,
        });

        const page = document.querySelector<HTMLElement>(".wall-page");
        // The wall is the page: a landmark region, not a modal dialog.
        expect(page).not.toBeNull();
        expect(page?.getAttribute("role")).toBe("region");
        expect(page?.getAttribute("aria-modal")).toBeNull();
        expect(document.querySelector(".compare-backdrop")).toBeNull();
        expect(document.querySelector(".compare-dialog")).toBeNull();
        // The shell owns the header (brand + route buttons); the panel renders
        // no header or exit affordance of its own.
        expect(page?.querySelector(".wall-header")).toBeNull();
        expect(page?.querySelector(".compare-back")).toBeNull();
        expect(page?.hidden).toBe(false);

        // The wall has no "outside": clicking its own surface must not close it.
        page?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(page?.hidden).toBe(false);

        // The router (via the shell header) is the only exit.
        handle.close();
        expect(page?.hidden).toBe(true);
        handle.dispose();
    });

    it("does not preselect a board, keeps a chosen one across reruns, and clears it when it leaves", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const first = twoBoardFilmstrip();
        const second = { ...first, tilings: [first.tilings[1]!, first.tilings[0]!] };
        const third = {
            ...first,
            tilings: [
                first.tilings[1]!,
                { ...first.tilings[0]!, geometry: "kagome", tiling_family: "kagome" },
            ],
        };
        const requestFilmstrip = vi
            .fn<SimulationBackend["requestFilmstrip"]>()
            .mockResolvedValueOnce(first)
            .mockResolvedValueOnce(second)
            .mockResolvedValueOnce(third);
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        const explainerText = () =>
            document.querySelector<HTMLElement>(".compare-explainer-body")?.textContent ?? "";
        const rerun = async (seed: string, expectedCalls: number) => {
            const seedField = document.querySelector<HTMLInputElement>(
                'input.compare-field[type="text"]',
            );
            if (!seedField) throw new Error("missing seed field");
            seedField.value = seed;
            seedField.dispatchEvent(new Event("input", { bubbles: true }));
            document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
            await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(expectedCalls));
        };

        // First run: nothing is preselected, so the inspector stays on the
        // general explainer rather than a phantom "focused board".
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        await vi.waitFor(() => expect(explainerText()).toContain("Same seed"));
        expect(explainerText()).not.toContain("Boardsquare");

        // Choosing a board fills the inspector; leaving speaker view keeps that
        // selection so the inspector still describes the last board looked at.
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        await vi.waitFor(() => expect(explainerText()).toContain("Boardsquare"));
        document.querySelector<HTMLButtonElement>(".compare-hero-back")?.click();
        expect(explainerText()).toContain("Boardsquare");

        // The selection survives a compatible rerun...
        await rerun("101", 2);
        await vi.waitFor(() => expect(explainerText()).toContain("Boardsquare"));

        // ...and clears back to the general explainer once that board leaves.
        await rerun("111", 3);
        await vi.waitFor(() => expect(explainerText()).toContain("Same seed"));
        expect(explainerText()).not.toContain("Boardsquare");
        handle.dispose();
    });

    it("Escape closes the config sheet before it exits speaker view", async () => {
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 800 });
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const handle = mountComparePanel({
            openOnMount: true,
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
        });
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        const filmstrip = () => document.querySelector<HTMLElement>(".compare-filmstrip");
        const sheet = () => document.querySelector<HTMLElement>(".compare-config-sheet");

        // Enter speaker view, then open the config sheet over it.
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(true);
        document
            .querySelector<HTMLButtonElement>('.compare-dock-icon[aria-label="Configure the run"]')
            ?.click();
        expect(sheet()?.classList.contains("is-open")).toBe(true);

        // First Escape closes the sheet but stays in speaker view.
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(sheet()?.classList.contains("is-open")).toBe(false);
        expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(true);

        // Second Escape returns to the gallery.
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(false);
        handle.dispose();
    });

    it("re-renders the explainer on a frame tick without disturbing the summary", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip: async () => twoBoardFilmstrip() },
            bootstrapData: bootstrapData(),
        });
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        // Focus a board so the explainer shows the per-generation view.
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        const generationCopy = (): string | undefined => {
            const items = [...document.querySelectorAll(".compare-explainer-item")];
            const row = items.find(
                (item) =>
                    item.querySelector(".compare-explainer-key")?.textContent === "Generation",
            );
            return row?.querySelector(".compare-explainer-copy")?.textContent ?? undefined;
        };
        expect(generationCopy()).toBe("0 of 1");

        // The summary's run button reflects the settled wall; capture it so we
        // can confirm a frame tick leaves the summary untouched.
        const setupRun = () =>
            document.querySelector<HTMLButtonElement>(".compare-setup-run")?.textContent;
        const summaryBefore = setupRun();
        const selectedChipBefore = document.querySelector(".compare-selected-chip");
        expect(selectedChipBefore).not.toBeNull();

        // Advance one generation via the transport's step control. This drives
        // onFrameChange, whose only render path is the explainer subscription.
        document
            .querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[aria-label="Step forward one generation"]',
            )
            ?.click();

        expect(generationCopy()).toBe("1 of 1");
        expect(setupRun()).toBe(summaryBefore);
        expect(document.querySelector(".compare-selected-chip")).toBe(selectedChipBefore);
        handle.dispose();
    });

    it("returns to the gallery from the hero's back button", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const handle = mountComparePanel({
            openOnMount: true,
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
        });
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });
        const filmstrip = () => document.querySelector<HTMLElement>(".compare-filmstrip");

        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(true);
        // The hero toolbelt's back button exits speaker view.
        const back = document.querySelector<HTMLButtonElement>(".compare-hero-back");
        expect(back).toBeTruthy();
        back?.click();
        expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(false);
        expect(
            document.querySelector<HTMLButtonElement>(".compare-inspector-replace")?.disabled,
        ).toBe(false);
        handle.dispose();
    });

    it("focuses a board into speaker view and lets Escape peel back to the gallery", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const twoBoard = (geometry: string) => ({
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
        });
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => ({
                rule_name: "conway",
                seed: "111",
                traversal: "bfs",
                frame_count: 2,
                grid_size: 16,
                tilings: [twoBoard("square"), twoBoard("hex")],
            }),
        };
        const handle = mountComparePanel({
            openOnMount: true,
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
        });
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        const filmstrip = () => document.querySelector<HTMLElement>(".compare-filmstrip");
        const page = () => document.querySelector<HTMLElement>(".wall-page");
        const toolbelt = document.querySelector<HTMLElement>(".compare-hero-toolbelt");
        const toolbeltActions = () =>
            [...(toolbelt?.querySelectorAll<HTMLButtonElement>("button") ?? [])].map(
                (button) => button.textContent,
            );
        const initialToolbeltActions = toolbeltActions();
        expect(toolbelt).not.toBeNull();
        expect(document.querySelector(".compare-inspector-body > .compare-hero-toolbelt")).toBe(
            toolbelt,
        );
        expect(initialToolbeltActions).toContain("Replace selected");
        expect(initialToolbeltActions).toContain("Remove selected");

        // Focus the first board -> speaker view, mirrored into the hash.
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(true);
        expect(
            document.querySelector(".compare-filmstrip-board.is-hero .compare-hero-toolbelt"),
        ).toBe(toolbelt);
        expect(toolbelt?.isConnected).toBe(true);
        expect(toolbeltActions()).toEqual(initialToolbeltActions);
        expect(
            document
                .querySelector<HTMLButtonElement>(".compare-inspector-replace")
                ?.getAttribute("aria-label"),
        ).toContain("square");
        expect(document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.title).toBe(
            "Keep at least two tilings on the wall",
        );
        expect(window.location.hash).toContain("focus=square");

        // Escape returns to the gallery (and clears the focus slot) without closing.
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(false);
        expect(window.location.hash).not.toContain("focus=");
        expect(page()?.hidden).toBe(false);
        expect(document.querySelector(".compare-inspector-body > .compare-hero-toolbelt")).toBe(
            toolbelt,
        );
        expect(toolbelt?.isConnected).toBe(true);
        expect(toolbeltActions()).toEqual(initialToolbeltActions);

        // The wall is the page: a further Escape does not leave it.
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(page()?.hidden).toBe(false);
        handle.dispose();
    });

    it("returns to the gallery when a re-run drops the focused board", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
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
        });
        let wallGeometries = ["square", "hex"];
        const requestFilmstrip = vi.fn(async () => ({
            rule_name: "conway",
            seed: "111",
            traversal: "bfs",
            frame_count: 2,
            grid_size: 16,
            tilings: wallGeometries.map(board),
        }));
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        // Focus square: speaker view, back button armed.
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        expect(document.querySelector(".compare-filmstrip--speaker")).not.toBeNull();
        const backButton = document.querySelector<HTMLButtonElement>(".compare-hero-back");
        expect(backButton?.disabled).toBe(false);

        // The next authoritative wall no longer contains the focused board.
        wallGeometries = ["hex", "kagome"];
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 12,
            grid_size: 16,
            geometries: wallGeometries,
        });
        const playButton = document.querySelector<HTMLButtonElement>(
            '.compare-filmstrip-btn[aria-label="Run comparison"]',
        );
        expect(playButton).not.toBeNull();
        playButton?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        await vi.waitFor(() =>
            expect(document.querySelector(".compare-filmstrip--speaker")).toBeNull(),
        );

        // Gallery restored: no focus slot in the URL, back button disarmed.
        expect(window.location.hash).not.toContain("focus=");
        expect(document.querySelector<HTMLButtonElement>(".compare-hero-back")?.disabled).toBe(
            true,
        );
        handle.dispose();
    });

    it("scrubs a focus slot that names no board instead of leaving it in the URL", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip: async () => twoBoardFilmstrip() },
            bootstrapData: bootstrapData(),
        });
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });
        const filmstrip = () => document.querySelector<HTMLElement>(".compare-filmstrip");

        // A stale or mistyped deep link while the wall is unfocused: the view
        // stays on the gallery, and the dead slot must not linger in the URL
        // claiming a focus that isn't there.
        window.location.hash = "#focus=not-a-board";
        window.dispatchEvent(new Event("hashchange"));
        await vi.waitFor(() => {
            expect(window.location.hash).not.toContain("focus=");
        });
        expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(false);

        // A valid slot still deep-links into speaker view afterwards.
        window.location.hash = "#focus=square";
        window.dispatchEvent(new Event("hashchange"));
        await vi.waitFor(() => {
            expect(filmstrip()?.classList.contains("compare-filmstrip--speaker")).toBe(true);
        });
        handle.dispose();
        window.history.replaceState(null, "", window.location.pathname);
    });

    it("keeps the seed workspace in Configure during speaker view (no seed rail)", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        // Focusing a board changes the stage layout only. Seed editing is edit
        // mode's job in either layout (paint gen 0 for the shared seed), so
        // the old reparenting rail is gone and the seed pad stays in the
        // config sheet for bit-level control.
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        expect(
            document.querySelector(".compare-stage-main")?.classList.contains("is-speaker"),
        ).toBe(true);
        expect(document.querySelector(".compare-seed-rail")).toBeNull();
        expect(
            document.querySelector(".compare-config-panel-setup .compare-seed-workspace"),
        ).not.toBeNull();
        handle.dispose();
    });

    it("replaces the wall explainer with focused-board context in speaker view", async () => {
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

        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();

        const explainer = document.querySelector<HTMLElement>(".compare-explainer");
        expect(explainer?.textContent).toContain("Focused board");
        expect(explainer?.textContent).toContain("Board");
        expect(explainer?.textContent).toContain("Generation");
        expect(explainer?.textContent).toContain("Live count");
        expect(explainer?.textContent).toContain("Current tiling");
        expect(explainer?.textContent).toContain("Open in Lab");
        expect(explainer?.textContent).not.toContain("Same seed");
        handle.dispose();
    });
});
