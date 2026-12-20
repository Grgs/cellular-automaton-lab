import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    fakeBackend,
    twoBoardFilmstrip,
    fakeGridView,
    forkSnapshot,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type { FilmstripRequest } from "../types/domain.js";
import type { SimulationBackend } from "../types/controller.js";
import type { FocusPaneServices } from "../pane/pane-core.js";

describe("comparison wall live forks", () => {
    useComparePanelEnvironment();

    it("forks the focused board's current generation into the Lab", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
        const onOpenPattern = vi.fn();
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
            onOpenPattern,
        });
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        // Focus the board (speaker view), step to gen 1, then open it in the Lab.
        document.querySelector<HTMLElement>(".compare-filmstrip-board")?.click();
        document
            .querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[title="Step forward one generation"]',
            )
            ?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-open-lab")?.click();

        expect(onOpenPattern).toHaveBeenCalledTimes(1);
        expect(openSpy).not.toHaveBeenCalled();
        const loaded = onOpenPattern.mock.calls.at(0)?.[0] as { cells_by_id?: unknown };
        expect(loaded?.cells_by_id).toEqual({ "c:2:1": 1 });
        handle.dispose();
    });

    it("forks the focused board into a live pane on the wall when a session is available", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const focusBackend: SimulationBackend = {
            ...backend,
            getState: async () => forkSnapshot(),
            postControl: (async () =>
                forkSnapshot()) as unknown as SimulationBackend["postControl"],
            setCells: (async () => forkSnapshot()) as unknown as SimulationBackend["setCells"],
            dispose: vi.fn(),
        };
        const backendFactory = vi.fn(() => focusBackend);
        const focusPaneServices: FocusPaneServices = {
            liveForks: { kind: "supported", baseSessionId: "sess", backendFactory },
            createGridView: () => fakeGridView(),
            buildEditorToolCells: (_state, _tool, startCell, _endCell, paintState) => [
                { ...startCell, state: paintState },
            ],
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
            focusPaneServices,
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        document.querySelector<HTMLElement>(".compare-filmstrip-board")?.click();
        const forkLive = document.querySelector<HTMLButtonElement>(".compare-hero-fork");
        expect(forkLive, "fork-live button present in speaker view").toBeTruthy();
        expect(forkLive?.textContent).toBe("Edit live");
        forkLive?.click();

        await vi.waitFor(() => {
            expect(
                document.querySelector<HTMLElement>(".compare-status")?.textContent ?? "",
            ).not.toContain("Fork failed");
            expect(document.querySelector(".compare-focus-pane")).not.toBeNull();
        });
        // The fork runs on a session derived from this board's geometry, and
        // the hero SVG is replaced.
        expect(backendFactory).toHaveBeenCalledWith("sess-focus-square");
        expect(
            document.querySelector(".compare-filmstrip-board.is-hero .compare-focus-pane"),
        ).not.toBeNull();
        // Already forked: the toolbelt's fork button hides (Discard, in the
        // pane's own chip, is the way to undo it).
        expect(document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.hidden).toBe(true);
        handle.dispose();
    });

    it("re-runs the whole wall from a fork's current state as the new shared seed", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => twoBoardFilmstrip());
        const filmstripBackend: SimulationBackend = { ...backend, requestFilmstrip };
        // The fork's live state: c:1:1 (bit 0 of the shared seed) is alive.
        const liveForkSnapshot = () => ({ ...forkSnapshot(), cell_states: [1] });
        const focusBackend: SimulationBackend = {
            ...backend,
            getState: async () => liveForkSnapshot(),
            postControl: (async () =>
                liveForkSnapshot()) as unknown as SimulationBackend["postControl"],
            setCells: (async () => liveForkSnapshot()) as unknown as SimulationBackend["setCells"],
            dispose: vi.fn(),
        };
        const focusPaneServices: FocusPaneServices = {
            liveForks: {
                kind: "supported",
                baseSessionId: "sess",
                backendFactory: () => focusBackend,
            },
            createGridView: () => fakeGridView(),
            buildEditorToolCells: (_state, _tool, startCell, _endCell, paintState) => [
                { ...startCell, state: paintState },
            ],
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
            focusPaneServices,
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));

        document.querySelector<HTMLElement>(".compare-filmstrip-board")?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-focus-pane")).not.toBeNull();
        });

        document.querySelector<HTMLButtonElement>(".compare-focus-pane-rejoin")?.click();

        // The fork's live cells pull back through the board's seed_order
        // (c:1:1 alive -> bit 0 -> "1"), become the shared seed, and the wall
        // re-runs from it -- which also disposes the fork.
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
                "Filmstrip ready",
            ),
        );
        const seedField = [
            ...document.querySelectorAll<HTMLInputElement>('input.compare-field[type="text"]'),
        ].find((input) => /^[01\s,]*$/.test(input.value) && !input.disabled);
        expect(seedField?.value).toBe("1");
        expect(requestFilmstrip.mock.calls.at(1)?.[0]).toMatchObject({ seed: "1" });
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-focus-pane")).toBeNull();
        });
        expect(focusBackend.dispose).toHaveBeenCalled();
        handle.dispose();
    });

    it("keeps a live fork running after leaving its board (persists across views)", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const focusBackend: SimulationBackend = {
            ...backend,
            getState: async () => forkSnapshot(),
            postControl: (async () =>
                forkSnapshot()) as unknown as SimulationBackend["postControl"],
            setCells: (async () => forkSnapshot()) as unknown as SimulationBackend["setCells"],
            dispose: vi.fn(),
        };
        const focusPaneServices: FocusPaneServices = {
            liveForks: {
                kind: "supported",
                baseSessionId: "sess",
                backendFactory: () => focusBackend,
            },
            createGridView: () => fakeGridView(),
            buildEditorToolCells: (_state, _tool, startCell, _endCell, paintState) => [
                { ...startCell, state: paintState },
            ],
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
            focusPaneServices,
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });

        const boards = () => document.querySelectorAll<HTMLElement>(".compare-filmstrip-board");
        boards()[0]?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-focus-pane")).not.toBeNull();
        });

        // Leave the board (back to the gallery): the fork is not disposed, and
        // its pane keeps rendering in that board's own (now non-hero) tile.
        document.querySelector<HTMLButtonElement>(".compare-hero-back")?.click();
        expect(focusBackend.dispose).not.toHaveBeenCalled();
        expect(document.querySelector(".compare-focus-pane")).not.toBeNull();
        expect(
            document.querySelector(".compare-filmstrip-board.is-hero .compare-focus-pane"),
        ).toBeNull();

        // Re-entering the same board shows the same live pane as the hero again
        // rather than re-forking it.
        boards()[0]?.click();
        expect(
            document.querySelector(".compare-filmstrip-board.is-hero .compare-focus-pane"),
        ).not.toBeNull();

        // Closing the wall (not just changing focus) does tear it down.
        handle.close();
        expect(focusBackend.dispose).toHaveBeenCalledTimes(1);
        handle.dispose();
    });

    it("forks two different boards at once, each keeping its own live pane", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const focusBackendFor = (): SimulationBackend => ({
            ...backend,
            getState: async () => forkSnapshot(),
            postControl: (async () =>
                forkSnapshot()) as unknown as SimulationBackend["postControl"],
            setCells: (async () => forkSnapshot()) as unknown as SimulationBackend["setCells"],
            dispose: vi.fn(),
        });
        const backendFactory = vi.fn(focusBackendFor);
        const focusPaneServices: FocusPaneServices = {
            liveForks: { kind: "supported", baseSessionId: "sess", backendFactory },
            createGridView: () => fakeGridView(),
            buildEditorToolCells: (_state, _tool, startCell, _endCell, paintState) => [
                { ...startCell, state: paintState },
            ],
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
            focusPaneServices,
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });

        const boards = () => document.querySelectorAll<HTMLElement>(".compare-filmstrip-board");
        boards()[0]?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-focus-pane")).toHaveLength(1);
        });

        boards()[1]?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-focus-pane")).toHaveLength(2);
        });
        expect(backendFactory).toHaveBeenCalledWith("sess-focus-square");
        expect(backendFactory).toHaveBeenCalledWith("sess-focus-hex");
        expect(window.location.hash).toContain("focus=hex");
        expect(document.querySelector(".compare-filmstrip--speaker")).not.toBeNull();
        expect(
            document.querySelector(".compare-filmstrip-board.is-hero .compare-filmstrip-label")
                ?.textContent,
        ).toBe("hex");

        // Discarding one (the current hero, hex) leaves the other running.
        const heroDiscard = document.querySelector<HTMLButtonElement>(
            ".compare-filmstrip-board.is-hero .compare-focus-pane-discard",
        );
        expect(heroDiscard).not.toBeNull();
        heroDiscard?.click();
        expect(document.querySelectorAll(".compare-focus-pane")).toHaveLength(1);
        expect(
            document.querySelector(".compare-filmstrip-board.is-hero .compare-focus-pane"),
        ).toBeNull();

        handle.dispose();
    });

    it("caps concurrent live forks when the host reports a capacity", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const focusBackend: SimulationBackend = {
            ...backend,
            getState: async () => forkSnapshot(),
            postControl: (async () =>
                forkSnapshot()) as unknown as SimulationBackend["postControl"],
            setCells: (async () => forkSnapshot()) as unknown as SimulationBackend["setCells"],
            dispose: vi.fn(),
        };
        const focusPaneServices: FocusPaneServices = {
            liveForks: {
                kind: "supported",
                baseSessionId: "standalone",
                backendFactory: () => focusBackend,
                maxConcurrent: 1,
            },
            createGridView: () => fakeGridView(),
            buildEditorToolCells: (_state, _tool, startCell, _endCell, paintState) => [
                { ...startCell, state: paintState },
            ],
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
            focusPaneServices,
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });

        const boards = () => document.querySelectorAll<HTMLElement>(".compare-filmstrip-board");
        boards()[0]?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-focus-pane")).toHaveLength(1);
        });

        boards()[1]?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.click();

        expect(document.querySelectorAll(".compare-focus-pane")).toHaveLength(1);
        expect(document.querySelector<HTMLElement>(".compare-status")?.textContent).toContain(
            "Only 1 live fork",
        );
        handle.dispose();
    });

    it("pauses playback and disposes the live focus pane when the wall closes", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const focusDispose = vi.fn();
        const focusBackend: SimulationBackend = {
            ...backend,
            getState: async () => forkSnapshot(),
            postControl: (async () =>
                forkSnapshot()) as unknown as SimulationBackend["postControl"],
            setCells: (async () => forkSnapshot()) as unknown as SimulationBackend["setCells"],
            dispose: focusDispose,
        };
        const focusPaneServices: FocusPaneServices = {
            liveForks: {
                kind: "supported",
                baseSessionId: "sess",
                backendFactory: () => focusBackend,
            },
            createGridView: () => fakeGridView(),
            buildEditorToolCells: (_state, _tool, startCell, _endCell, paintState) => [
                { ...startCell, state: paintState },
            ],
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
            focusPaneServices,
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        document.querySelector<HTMLElement>(".compare-filmstrip-board")?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-focus-pane")).not.toBeNull();
        });

        const playPause = document.querySelector<HTMLButtonElement>(
            '.compare-filmstrip-btn[title="Play / pause"]',
        );
        playPause?.click();
        expect(playPause?.textContent).toBe("⏸ Pause");

        handle.close();

        expect(document.querySelector<HTMLElement>(".wall-page")?.hidden).toBe(true);
        expect(playPause?.textContent).toBe("▶ Play");
        expect(document.querySelector(".compare-focus-pane")).toBeNull();
        expect(focusDispose).toHaveBeenCalledTimes(1);
        handle.dispose();
    });

    it("still attaches a fork to its own board if focus changes before it lands", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const focusDispose = vi.fn();
        const focusBackend: SimulationBackend = {
            ...backend,
            getState: async () => forkSnapshot(),
            postControl: (async () =>
                forkSnapshot()) as unknown as SimulationBackend["postControl"],
            setCells: (async () => forkSnapshot()) as unknown as SimulationBackend["setCells"],
            dispose: focusDispose,
        };
        const focusPaneServices: FocusPaneServices = {
            liveForks: {
                kind: "supported",
                baseSessionId: "sess",
                backendFactory: () => focusBackend,
            },
            createGridView: () => fakeGridView(),
            buildEditorToolCells: (_state, _tool, startCell, _endCell, paintState) => [
                { ...startCell, state: paintState },
            ],
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
            focusPaneServices,
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        document.querySelector<HTMLElement>(".compare-filmstrip-board")?.click();
        document.querySelector<HTMLButtonElement>(".compare-hero-fork")?.click();
        // Unfocus before the async fork (dynamic import + backend factory)
        // resolves. The fork targets its own board by geometry, not whichever
        // board happens to be the hero, so it still attaches successfully.
        document.querySelector<HTMLElement>(".compare-filmstrip-board")?.click();

        await vi.waitFor(() => {
            expect(document.querySelector(".compare-focus-pane")).not.toBeNull();
        });
        expect(focusDispose).not.toHaveBeenCalled();
        expect(
            document.querySelector(".compare-filmstrip-board.is-hero .compare-focus-pane"),
        ).toBeNull();
        expect(
            document.querySelector<HTMLElement>(".compare-status")?.textContent ?? "",
        ).not.toContain("Fork failed");
        handle.dispose();
    });

    it("forks the focused board into the Lab when no live session is available", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripBackend: SimulationBackend = {
            ...backend,
            requestFilmstrip: async () => twoBoardFilmstrip(),
        };
        const onOpenPattern = vi.fn();
        const focusPaneServices: FocusPaneServices = {
            liveForks: {
                kind: "fallback",
                behavior: "open-in-lab",
                explanation: "Live forks are unavailable in this host.",
            },
            createGridView: () => fakeGridView(),
            buildEditorToolCells: (_state, _tool, startCell, _endCell, paintState) => [
                { ...startCell, state: paintState },
            ],
        };
        const handle = mountComparePanel({
            backend: filmstripBackend,
            bootstrapData: bootstrapData(),
            onOpenPattern,
            focusPaneServices,
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-filmstrip-board")).not.toBeNull();
        });

        document.querySelector<HTMLElement>(".compare-filmstrip-board")?.click();
        expect(document.querySelector(".compare-hero-fork")).toBeNull();
        const openInLab = document.querySelector<HTMLButtonElement>(".compare-hero-open-lab");
        expect(openInLab).toBeTruthy();
        expect(openInLab?.textContent).toBe("Open in Lab");
        openInLab?.click();

        // No live session: the explicit Lab action opens the frame in the Lab.
        expect(onOpenPattern).toHaveBeenCalledTimes(1);
        expect(document.querySelector(".compare-focus-pane")).toBeNull();
        handle.dispose();
    });
});
