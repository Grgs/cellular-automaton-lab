import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    fakeBackend,
    twoBoardFilmstrip,
    fakeGridView,
    forkSnapshot,
    mountWithLoadedFilmstrip,
    paintCell,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type { SeedFilmstripResult, TopologyPreviewRequest } from "../types/domain.js";
import type { SimulationBackend } from "../types/controller.js";
import type { FocusPaneServices } from "../pane/pane-core.js";

describe("comparison wall edit mode", () => {
    useComparePanelEnvironment();

    it("edit mode paints the shared seed at gen 0 and re-runs the wall", async () => {
        const { handle, filmstripRequest, sourceFilmstrip, seedField, editToggle } =
            await mountWithLoadedFilmstrip();
        const originalFrameZero = sourceFilmstrip.tilings.map((tiling) => ({
            ...(tiling.frames[0] ?? {}),
        }));

        // The toggle waits for a loaded run, then arms edit mode.
        expect(editToggle.disabled).toBe(false);
        expect(editToggle.getAttribute("aria-pressed")).toBe("false");
        editToggle.click();
        expect(editToggle.getAttribute("aria-pressed")).toBe("true");
        expect(document.querySelector(".compare-filmstrip.is-editing")).not.toBeNull();
        const boardsBefore = [
            ...document.querySelectorAll<HTMLElement>(".compare-filmstrip-board"),
        ];

        // Painting c:1:1 (bit 0 of "101") clears that bit; the board is not
        // zoomed by the click.
        paintCell("c:1:1");
        expect(seedField.value).toBe("001");
        expect(document.querySelector(".compare-filmstrip-board.is-hero")).toBeNull();

        // Generation 0 re-projects immediately on every board (the painted cell
        // goes dead), and the authoritative re-run is debounced behind it.
        await vi.waitFor(() => {
            const polygons = document.querySelectorAll('[data-cell-id="c:1:1"]');
            expect(polygons.length).toBeGreaterThan(0);
            for (const polygon of polygons) {
                expect(polygon.classList.contains("is-live")).toBe(false);
            }
        });
        expect(sourceFilmstrip.tilings.map((tiling) => tiling.frames[0])).toEqual(
            originalFrameZero,
        );
        await vi.waitFor(
            () => {
                expect(filmstripRequest).toHaveBeenCalledTimes(2);
            },
            { timeout: 3000 },
        );
        const boardsAfter = [...document.querySelectorAll<HTMLElement>(".compare-filmstrip-board")];
        expect(boardsAfter).toHaveLength(2);
        expect(boardsAfter[0]).toBe(boardsBefore[0]);
        expect(boardsAfter[1]).toBe(boardsBefore[1]);
        expect(document.querySelector<HTMLElement>(".compare-wall-loading")?.hidden).toBe(true);
        handle.dispose();
    });

    it("keeps edit-triggered reruns quiet while the existing wall stays mounted", async () => {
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
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        resolvers.shift()?.(twoBoardFilmstrip());
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });
        const firstBoard = document.querySelector<HTMLElement>(".compare-filmstrip-board");
        expect(firstBoard).not.toBeNull();

        document.querySelector<HTMLButtonElement>(".compare-edit-toggle")?.click();
        paintCell("c:1:1");
        await vi.waitFor(
            () => {
                expect(requestFilmstrip).toHaveBeenCalledTimes(2);
            },
            { timeout: 3000 },
        );

        expect(document.querySelector<HTMLElement>(".compare-wall-loading")?.hidden).toBe(true);
        expect(
            document
                .querySelector<HTMLElement>(".compare-filmstrip-area")
                ?.classList.contains("is-loading"),
        ).toBe(false);
        expect(document.querySelector<HTMLElement>(".compare-filmstrip-board")).toBe(firstBoard);

        resolvers.shift()?.(twoBoardFilmstrip());
        await vi.waitFor(() => {
            expect(document.querySelector<HTMLElement>(".compare-filmstrip-board")).toBe(
                firstBoard,
            );
        });
        handle.dispose();
    });

    it("edit mode leaves zooming to the expand glyph", async () => {
        const { handle, editToggle } = await mountWithLoadedFilmstrip();
        editToggle.click();

        const expand = document.querySelector<HTMLElement>(
            ".compare-filmstrip-board .compare-filmstrip-expand",
        );
        expand?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(document.querySelector(".compare-filmstrip-board.is-hero")).not.toBeNull();

        expand?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(document.querySelector(".compare-filmstrip-board.is-hero")).toBeNull();
        handle.dispose();
    });

    it("rewinds to the seed frame when edit mode paints away from gen 0", async () => {
        const onOpenPattern = vi.fn();
        const { handle, filmstripRequest, seedField, editToggle } = await mountWithLoadedFilmstrip({
            onOpenPattern,
        });
        editToggle.click();

        document
            .querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[title="Step forward one generation"]',
            )
            ?.click();
        paintCell("c:1:1");

        // Edit seed always edits the shared generation-0 seed. It should not
        // open the board in the Lab or detach it from the shared wall clock.
        expect(seedField.value).toBe("001");
        expect(onOpenPattern).not.toHaveBeenCalled();
        expect(document.querySelector(".compare-filmstrip-counter")?.textContent).toBe("gen 0 / 1");
        expect(document.querySelector(".compare-focus-pane")).toBeNull();
        await vi.waitFor(
            () => {
                expect(filmstripRequest).toHaveBeenCalledTimes(2);
            },
            { timeout: 3000 },
        );
        handle.dispose();
    });

    it("keeps edit-mode paints on the shared seed even when live fork support exists", async () => {
        const { backend } = fakeBackend();
        const setCells = vi.fn(async () => forkSnapshot());
        const focusBackend: SimulationBackend = {
            ...backend,
            getState: async () => forkSnapshot(),
            postControl: (async () =>
                forkSnapshot()) as unknown as SimulationBackend["postControl"],
            setCells: setCells as unknown as SimulationBackend["setCells"],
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
        const { handle, filmstripRequest, seedField, editToggle } = await mountWithLoadedFilmstrip({
            focusPaneServices,
        });
        editToggle.click();

        document
            .querySelector<HTMLButtonElement>(
                '.compare-filmstrip-btn[title="Step forward one generation"]',
            )
            ?.click();
        paintCell("c:1:1");

        expect(seedField.value).toBe("001");
        expect(backendFactory).not.toHaveBeenCalled();
        expect(setCells).not.toHaveBeenCalled();
        expect(document.querySelector(".compare-focus-pane")).toBeNull();
        expect(document.querySelector(".compare-filmstrip-board.is-hero")).toBeNull();
        await vi.waitFor(
            () => {
                expect(filmstripRequest).toHaveBeenCalledTimes(2);
            },
            { timeout: 3000 },
        );
        handle.dispose();
    });

    it("converts a shape seed to an editable bit-string on first paint", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const filmstripRequest = vi.fn(async () => twoBoardFilmstrip());
        const handle = mountComparePanel({
            openOnMount: true,
            backend: { ...backend, requestFilmstrip: filmstripRequest },
            bootstrapData: bootstrapData(),
        });
        const shapeSelect = [
            ...document.querySelectorAll<HTMLSelectElement>("select.compare-field"),
        ].find((select) => [...select.options].some((option) => option.value === "r-pentomino"));
        if (!shapeSelect) {
            throw new Error("shape select not found");
        }
        shapeSelect.value = "r-pentomino";
        shapeSelect.dispatchEvent(new Event("change", { bubbles: true }));
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });

        document.querySelector<HTMLButtonElement>(".compare-edit-toggle")?.click();
        const polygon = document.querySelector('.compare-filmstrip-board [data-cell-id="c:1:1"]');
        polygon?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

        // frames[0] = {c:1:1} pulls back to "1"; painting that cell toggles it
        // off, leaving the converted, editable seed "0" and no shape selection.
        expect(shapeSelect.value).toBe("");
        const seedField = [
            ...document.querySelectorAll<HTMLInputElement>('input.compare-field[type="text"]'),
        ].find((input) => /^[01\s,]*$/.test(input.value) && !input.disabled);
        expect(seedField?.value).toBe("0");
        expect(document.querySelector(".compare-status")?.textContent).toContain("converted");
        handle.dispose();
    });

    it("keeps the seed-placement previews live after a paint converts shape to bits", async () => {
        const { mountComparePanel } = await import("./compare-panel.js");
        const { backend } = fakeBackend();
        const basePreview = await backend.previewTopology({ geometry: "square", grid_size: 16 });
        // Mirror the server: pattern requests answer with shape placements and
        // no traversal order; traversal requests answer with the order.
        const previewTopology = vi.fn(async (request: TopologyPreviewRequest) =>
            request.pattern
                ? { ...basePreview, shape_cells: { "c:1:1": 1 } }
                : { ...basePreview, order: ["c:1:1"] },
        );
        const handle = mountComparePanel({
            openOnMount: true,
            backend: {
                ...backend,
                requestFilmstrip: async () => twoBoardFilmstrip(),
                previewTopology,
            },
            bootstrapData: bootstrapData(),
        });
        const shapeSelect = [
            ...document.querySelectorAll<HTMLSelectElement>("select.compare-field"),
        ].find((select) => [...select.options].some((option) => option.value === "r-pentomino"));
        if (!shapeSelect) {
            throw new Error("shape select not found");
        }
        shapeSelect.value = "r-pentomino";
        shapeSelect.dispatchEvent(new Event("change", { bubbles: true }));
        [...document.querySelectorAll<HTMLButtonElement>(".compare-run")]
            .find((button) => button.textContent === "Run comparison")
            ?.click();
        await vi.waitFor(() => {
            expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        });

        // Painting converts the shape to bits ("1" -> toggled to "0").
        document.querySelector<HTMLButtonElement>(".compare-edit-toggle")?.click();
        document
            .querySelector('.compare-filmstrip-board [data-cell-id="c:1:1"]')
            ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        const seedField = [
            ...document.querySelectorAll<HTMLInputElement>('input.compare-field[type="text"]'),
        ].find((input) => /^[01\s,]*$/.test(input.value) && !input.disabled);
        expect(seedField?.value).toBe("0");

        // Typing bits must render on the placement thumbnails. Before the
        // conversion refetched them, they were still the shape-mode responses
        // (no traversal order), which map every bit string to an empty board.
        seedField!.value = "1";
        seedField!.dispatchEvent(new Event("input", { bubbles: true }));
        // Let the redraw debounce flush first: until it fires, the stale
        // shape-placement thumbnails (also accent-filled) still sit in the DOM
        // and would satisfy the assertion vacuously.
        await new Promise((resolve) => setTimeout(resolve, 150));
        await vi.waitFor(() => {
            const live = [
                ...document.querySelectorAll<SVGElement>(".compare-seedpreview svg [fill]"),
            ].filter((node) => (node.getAttribute("fill") ?? "").includes("accent"));
            expect(live.length).toBeGreaterThan(0);
        });
        handle.dispose();
    });
});
