import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    fakeBackend,
    twoBoardFilmstrip,
    threeBoardFilmstrip,
    filmstripFor,
    deferred,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type { FilmstripRequest, SeedFilmstripResult } from "../types/domain.js";

describe("comparison wall membership and undo", () => {
    useComparePanelEnvironment();

    it("removes a board from the wall locally without a rebuild", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => threeBoardFilmstrip());
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 12,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        expect(requestFilmstrip).toHaveBeenCalledTimes(1);
        expect(document.querySelectorAll(".compare-filmstrip-remove")).toHaveLength(0);

        // Every survivor's frames are already here, so removal drops the board
        // in place -- instantly, with no second request to the backend.
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.click();

        expect(document.querySelector(".compare-status")?.textContent).toContain("Removed");
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        expect(
            [...document.querySelectorAll(".compare-filmstrip-label")].map(
                (label) => label.textContent,
            ),
        ).toEqual(["hex", "tri"]);
        expect(
            document.querySelector(".compare-filmstrip-board.is-selected .compare-filmstrip-label")
                ?.textContent,
        ).toBe("hex");
        expect(window.location.hash).not.toContain("focus=");
        expect(document.querySelector(".compare-stage-caption")?.textContent).toContain(
            "2 tilings",
        );
        expect(document.querySelector(".compare-status")?.textContent).toContain(
            "Filmstrip ready — 2 tilings",
        );
        document
            .querySelector<HTMLButtonElement>('.compare-filmstrip-btn[aria-label="Play / pause"]')
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelector(".compare-status")?.textContent).toContain(
                "Playing 2 tilings",
            );
        });
        expect(document.querySelector(".compare-status")?.textContent).not.toContain("Removed");
        // Give any (unwanted) debounced rerun its window, then confirm none fired.
        await new Promise((resolve) => window.setTimeout(resolve, 900));
        expect(requestFilmstrip).toHaveBeenCalledTimes(1);
        handle.dispose();
    });

    it("undoes and redoes a local removal with exact order, focus, and playback frame", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (request: FilmstripRequest) =>
            filmstripFor(request.geometries),
        );
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 4,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });

        document
            .querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[aria-label="Step forward one generation"]',
            )
            ?.click();
        expect(document.querySelector(".compare-filmstrip-counter")?.textContent).toBe("gen 1 / 3");
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.click();

        const labels = () =>
            [...document.querySelectorAll(".compare-filmstrip-label")].map(
                (label) => label.textContent,
            );
        const historyAction = () =>
            document.querySelector<HTMLButtonElement>(".compare-history-action");
        expect(labels()).toEqual(["hex", "kagome"]);
        expect(historyAction()?.textContent).toBe("Undo");
        expect(document.querySelector(".compare-history-snackbar")?.textContent).toContain(
            "Remove square",
        );

        handle.close();
        handle.open();
        expect(historyAction()?.textContent).toBe("Undo");
        historyAction()?.click();
        await vi.waitFor(() => expect(labels()).toEqual(["square", "hex", "kagome"]));
        await vi.waitFor(() => expect(historyAction()?.textContent).toBe("Redo"));
        expect(requestFilmstrip).toHaveBeenCalledTimes(1);
        expect(document.querySelector(".compare-filmstrip-counter")?.textContent).toBe("gen 1 / 3");
        expect(
            document.querySelector(".compare-filmstrip-board.is-selected .compare-filmstrip-label")
                ?.textContent,
        ).toBe("square");
        expect(document.querySelector(".compare-filmstrip--speaker")).not.toBeNull();
        expect(window.location.hash).toContain("focus=square");

        historyAction()?.click();
        await vi.waitFor(() => expect(labels()).toEqual(["hex", "kagome"]));
        await vi.waitFor(() => expect(historyAction()?.textContent).toBe("Undo"));
        expect(document.querySelector(".compare-filmstrip-counter")?.textContent).toBe("gen 1 / 3");
        expect(
            document.querySelector(".compare-filmstrip-board.is-selected .compare-filmstrip-label")
                ?.textContent,
        ).toBe("hex");
        expect(document.querySelector(".compare-filmstrip--speaker")).toBeNull();
        expect(window.location.hash).not.toContain("focus=");
        expect(historyAction()?.textContent).toBe("Undo");
        expect(requestFilmstrip).toHaveBeenCalledTimes(1);
        handle.dispose();
    });

    it("restores the wall's playing state through removal undo and redo", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const handle = mountComparePanel({
            backend: {
                ...backend,
                requestFilmstrip: async (request) =>
                    filmstripFor(request.geometries, { frameCount: 12 }),
            },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 12,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        const playButton = () =>
            document.querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[aria-label="Play / pause"]',
            );
        playButton()?.click();
        expect(playButton()?.textContent).toBe("⏸ Pause");
        document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.click();

        const historyAction = () =>
            document.querySelector<HTMLButtonElement>(".compare-history-action");
        historyAction()?.click();
        await vi.waitFor(() => expect(historyAction()?.textContent).toBe("Redo"));
        expect(playButton()?.textContent).toBe("⏸ Pause");
        historyAction()?.click();
        await vi.waitFor(() => expect(historyAction()?.textContent).toBe("Undo"));
        expect(playButton()?.textContent).toBe("⏸ Pause");
        playButton()?.click();
        handle.dispose();
    });

    it("cancels a pending membership update when undo restores an earlier wall", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const pendingAdd = deferred<SeedFilmstripResult>();
        let pendingSignal: AbortSignal | undefined;
        const requestFilmstrip = vi.fn(
            async (
                request: FilmstripRequest,
                requestOptions?: { signal?: AbortSignal },
            ): Promise<SeedFilmstripResult> => {
                if (requestFilmstrip.mock.calls.length === 1) {
                    return filmstripFor(request.geometries);
                }
                pendingSignal = requestOptions?.signal;
                return pendingAdd.promise;
            },
        );
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 4,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.click();
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);

        document.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.click();
        const penroseChoice = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice"),
        ].find((choice) => choice.textContent?.includes("Penrose"));
        penroseChoice?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        expect(
            document.querySelector<HTMLButtonElement>(".compare-history-action")?.textContent,
        ).toBe("Undo");

        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        expect(pendingSignal?.aborted).toBe(true);

        pendingAdd.resolve(filmstripFor(["hex", "kagome", "penrose"]));
        await Promise.resolve();
        await Promise.resolve();
        expect(
            [...document.querySelectorAll(".compare-filmstrip-label")].map(
                (label) => label.textContent,
            ),
        ).toEqual(["square", "hex", "kagome"]);
        await vi.waitFor(() =>
            expect(
                document.querySelector<HTMLButtonElement>(".compare-history-action")?.textContent,
            ).toBe("Redo"),
        );
        expect(requestFilmstrip).toHaveBeenCalledTimes(2);
        handle.dispose();
    });

    it("rebases a pending wall rerun onto the survivors of a local removal", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const template = twoBoardFilmstrip().tilings[0]!;
        const requestFilmstrip = vi.fn(async (request: FilmstripRequest) => ({
            ...threeBoardFilmstrip(),
            frame_count: request.frames ?? 12,
            tilings: request.geometries.map((geometry) => ({
                ...template,
                geometry,
                tiling_family: geometry,
            })),
        }));
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 12,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(1));
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        await vi.waitFor(() => {
            expect(
                document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.disabled,
            ).toBe(false);
        });

        const wallGenerations = [...document.querySelectorAll<HTMLLabelElement>("label")]
            .find((label) => label.textContent?.includes("Wall generations"))
            ?.querySelector<HTMLInputElement>('input[type="number"]');
        if (!wallGenerations) throw new Error("missing wall generations input");
        wallGenerations.value = "13";
        wallGenerations.dispatchEvent(new Event("input", { bubbles: true }));
        document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.click();

        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2), {
            timeout: 1_500,
        });
        expect(requestFilmstrip.mock.calls[1]?.[0]).toMatchObject({
            frames: 13,
            geometries: ["hex", "kagome"],
        });
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });
        expect(
            [...document.querySelectorAll<HTMLButtonElement>(".compare-filmstrip-label")].map(
                (label) => label.textContent,
            ),
        ).toEqual(["hex", "kagome"]);
        expect(document.querySelector(".compare-stage-caption")?.textContent).toContain(
            "2 tilings",
        );
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(true);
        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        expect(wallGenerations.value).toBe("13");
        handle.dispose();
    });

    it("keeps the selected Remove action visible, disabled, and explained at the floor", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => threeBoardFilmstrip());
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        // Pin the selection to exactly the three displayed boards so the
        // two-board floor is genuinely one removal away.
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 12,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document
            .querySelector<HTMLButtonElement>('.compare-filmstrip-btn[aria-label="Run comparison"]')
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });

        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        const removeSelected = document.querySelector<HTMLButtonElement>(
            ".compare-inspector-remove",
        );
        expect(removeSelected?.disabled).toBe(false);
        removeSelected?.click();

        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        expect(removeSelected?.isConnected).toBe(true);
        expect(removeSelected?.disabled).toBe(true);
        expect(removeSelected?.title).toBe("Keep at least two tilings on the wall");
        expect(removeSelected?.getAttribute("aria-label")).toContain("selected");
        await new Promise((resolve) => window.setTimeout(resolve, 900));
        expect(requestFilmstrip).toHaveBeenCalledTimes(1);
        handle.dispose();
    });

    it("keeps a replacement in the selected board's wall position", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const template = twoBoardFilmstrip().tilings[0]!;
        const requestFilmstrip = vi.fn(async (request: FilmstripRequest) => ({
            ...threeBoardFilmstrip(),
            tilings: request.geometries.map((geometry) => ({
                ...template,
                geometry,
                tiling_family: geometry,
            })),
        }));
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 12,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });

        document.querySelectorAll<HTMLElement>(".compare-filmstrip-board-chrome")[1]?.click();
        const replaceSelected = document.querySelector<HTMLButtonElement>(
            ".compare-inspector-replace",
        );
        expect(replaceSelected?.textContent).toBe("Replace selected");
        expect(replaceSelected?.getAttribute("aria-label")).toContain("hex");
        replaceSelected?.click();
        expect(
            document.querySelector<HTMLInputElement>(".compare-board-tiling-picker-search"),
        ).toBe(document.activeElement);
        const penroseChoice = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice"),
        ].find((choice) => choice.textContent?.includes("Penrose"));
        expect(penroseChoice?.disabled).toBe(false);
        penroseChoice?.click();

        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        expect(requestFilmstrip.mock.calls.at(1)?.[0]?.geometries).toEqual([
            "square",
            "penrose",
            "kagome",
        ]);
        await vi.waitFor(() =>
            expect(
                [...document.querySelectorAll(".compare-filmstrip-label")].map(
                    (label) => label.textContent,
                ),
            ).toEqual(["square", "penrose", "kagome"]),
        );
        expect(window.location.hash).toContain("focus=penrose");
        await vi.waitFor(() =>
            expect(
                document.querySelector(
                    ".compare-filmstrip-board.is-selected .compare-filmstrip-label",
                )?.textContent,
            ).toBe("penrose"),
        );
        const historyAction = () =>
            document.querySelector<HTMLButtonElement>(".compare-history-action");
        expect(document.querySelector(".compare-history-snackbar")?.textContent).toContain(
            "Replace Hex with Penrose",
        );
        historyAction()?.click();
        await vi.waitFor(() =>
            expect(
                [...document.querySelectorAll(".compare-filmstrip-label")].map(
                    (label) => label.textContent,
                ),
            ).toEqual(["square", "hex", "kagome"]),
        );
        await vi.waitFor(() => expect(historyAction()?.textContent).toBe("Redo"));
        expect(window.location.hash).toContain("focus=hex");
        expect(
            document.querySelector(".compare-filmstrip-board.is-selected .compare-filmstrip-label")
                ?.textContent,
        ).toBe("hex");

        historyAction()?.click();
        await vi.waitFor(() =>
            expect(
                [...document.querySelectorAll(".compare-filmstrip-label")].map(
                    (label) => label.textContent,
                ),
            ).toEqual(["square", "penrose", "kagome"]),
        );
        await vi.waitFor(() => expect(historyAction()?.textContent).toBe("Undo"));
        expect(window.location.hash).toContain("focus=penrose");
        expect(requestFilmstrip).toHaveBeenCalledTimes(2);
        handle.dispose();
    });

    it("adds a tiling directly from the wall's searchable picker", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (_request: FilmstripRequest) => threeBoardFilmstrip());
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });

        document.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.click();
        expect(document.activeElement?.className).toContain("compare-board-tiling-picker-search");
        const penroseChoice = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice"),
        ].find((choice) => choice.textContent?.includes("Penrose"));
        expect(penroseChoice?.disabled).toBe(false);
        penroseChoice?.click();

        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        expect(requestFilmstrip.mock.calls.at(1)?.[0]?.geometries.at(-1)).toBe("penrose");
        handle.dispose();
    });

    it("commits async add history only after install and yields shortcuts to editors", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const pendingAdd = deferred<SeedFilmstripResult>();
        const requestFilmstrip = vi.fn(
            async (request: FilmstripRequest): Promise<SeedFilmstripResult> =>
                requestFilmstrip.mock.calls.length === 1
                    ? filmstripFor(request.geometries)
                    : pendingAdd.promise,
        );
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 4,
            grid_size: 16,
            geometries: ["square", "hex"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });

        document.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.click();
        const penroseChoice = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice"),
        ].find((choice) => choice.textContent?.includes("Penrose"));
        penroseChoice?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(true);

        pendingAdd.resolve(filmstripFor(["square", "hex", "penrose"]));
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(
            false,
        );
        expect(document.querySelector(".compare-history-snackbar")?.textContent).toContain(
            "Add Penrose",
        );

        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });
        await vi.waitFor(() =>
            expect(
                document.querySelector<HTMLButtonElement>(".compare-history-action")?.textContent,
            ).toBe("Redo"),
        );

        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                metaKey: true,
                shiftKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        await vi.waitFor(() =>
            expect(
                document.querySelector<HTMLButtonElement>(".compare-history-action")?.textContent,
            ).toBe("Undo"),
        );
        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                metaKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });
        await vi.waitFor(() =>
            expect(
                document.querySelector<HTMLButtonElement>(".compare-history-action")?.textContent,
            ).toBe("Redo"),
        );

        const seedInput = document.querySelector<HTMLInputElement>(
            '.compare-config-panel-setup input[type="text"]',
        );
        seedInput?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        await Promise.resolve();
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);

        const wallPage = document.querySelector<HTMLElement>(".wall-page");
        if (!wallPage) throw new Error("missing wall page");
        const contenteditable = document.createElement("div");
        contenteditable.setAttribute("contenteditable", "true");
        for (const editor of [
            document.createElement("select"),
            document.createElement("textarea"),
            contenteditable,
        ]) {
            wallPage.append(editor);
            editor.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "y",
                    ctrlKey: true,
                    bubbles: true,
                    cancelable: true,
                }),
            );
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
            editor.remove();
        }

        const alreadyHandled = new KeyboardEvent("keydown", {
            key: "y",
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
        });
        alreadyHandled.preventDefault();
        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(alreadyHandled);
        await Promise.resolve();
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);

        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "y",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        expect(requestFilmstrip).toHaveBeenCalledTimes(2);
        handle.dispose();
    });

    it("does not resurrect a pending membership history intent after configuration clears it", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const pendingAdd = deferred<SeedFilmstripResult>();
        const requestFilmstrip = vi.fn(
            async (request: FilmstripRequest): Promise<SeedFilmstripResult> =>
                requestFilmstrip.mock.calls.length === 1
                    ? filmstripFor(request.geometries)
                    : pendingAdd.promise,
        );
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 4,
            grid_size: 16,
            geometries: ["square", "hex"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });

        document.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.click();
        [...document.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice")]
            .find((choice) => choice.textContent?.includes("Penrose"))
            ?.click();
        await vi.waitFor(() => expect(requestFilmstrip).toHaveBeenCalledTimes(2));

        const seedInput = document.querySelector<HTMLInputElement>(
            '.compare-config-panel-setup input[type="text"]',
        );
        if (!seedInput) throw new Error("missing seed input");
        seedInput.value = "101";
        seedInput.dispatchEvent(new Event("input", { bubbles: true }));

        pendingAdd.resolve(filmstripFor(["square", "hex", "penrose"]));
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(true);
        handle.dispose();
    });

    it("does not record a failed membership update", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(
            async (request: FilmstripRequest): Promise<SeedFilmstripResult> => {
                if (requestFilmstrip.mock.calls.length === 1) {
                    return filmstripFor(request.geometries);
                }
                throw new Error("membership failed");
            },
        );
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 4,
            grid_size: 16,
            geometries: ["square", "hex"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });

        document.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.click();
        const penroseChoice = [
            ...document.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice"),
        ].find((choice) => choice.textContent?.includes("Penrose"));
        penroseChoice?.click();

        await vi.waitFor(() =>
            expect(document.querySelector(".compare-status")?.textContent).toContain(
                "membership failed",
            ),
        );
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(true);
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);

        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        await Promise.resolve();
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        expect(requestFilmstrip).toHaveBeenCalledTimes(2);
        handle.dispose();
    });

    it("clears wall history when a non-membership configuration changes", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (request: FilmstripRequest) =>
            filmstripFor(request.geometries),
        );
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 4,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.click();
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(
            false,
        );

        const seedInput = document.querySelector<HTMLInputElement>(
            '.compare-config-panel-setup input[type="text"]',
        );
        if (!seedInput) throw new Error("missing seed input");
        seedInput.value = "101";
        seedInput.dispatchEvent(new Event("input", { bubbles: true }));
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(true);

        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        handle.dispose();
    });

    it("clears wall history when a loaded run replaces the workspace", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const requestFilmstrip = vi.fn(async (request: FilmstripRequest) =>
            filmstripFor(request.geometries),
        );
        const handle = mountComparePanel({
            backend: { ...backend, requestFilmstrip },
            bootstrapData: bootstrapData(),
        });
        handle.open();
        await handle.applyRunConfig({
            seed: "111",
            rule: "conway",
            traversal: "bfs",
            frames: 4,
            grid_size: 16,
            geometries: ["square", "hex", "kagome"],
        });
        document.querySelector<HTMLButtonElement>(".compare-setup-run")?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(3);
        });
        document.querySelector<HTMLElement>(".compare-filmstrip-board-chrome")?.click();
        document.querySelector<HTMLButtonElement>(".compare-inspector-remove")?.click();
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(
            false,
        );

        await handle.applyRunConfig({
            seed: "101",
            rule: "conway",
            traversal: "bfs",
            frames: 5,
            grid_size: 16,
            geometries: ["square", "hex"],
        });
        expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(true);
        const loadedRunLabels = [...document.querySelectorAll(".compare-filmstrip-label")].map(
            (label) => label.textContent,
        );
        expect(loadedRunLabels).toHaveLength(2);

        document.querySelector<HTMLElement>(".wall-page")?.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "z",
                ctrlKey: true,
                bubbles: true,
                cancelable: true,
            }),
        );
        expect(
            [...document.querySelectorAll(".compare-filmstrip-label")].map(
                (label) => label.textContent,
            ),
        ).toEqual(loadedRunLabels);
        handle.dispose();
    });
});
