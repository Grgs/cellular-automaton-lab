import { describe, expect, it, vi } from "vitest";
import type { SeedFilmstripResult } from "../types/domain.js";
import type { FilmstripViewController } from "./compare-filmstrip-view.js";
import { createCompareFilmstripPresentation } from "./compare-filmstrip-presentation.js";

function filmstrip(): SeedFilmstripResult {
    return {
        rule_name: "conway",
        seed: "1",
        traversal: "bfs",
        frame_count: 1,
        grid_size: 4,
        tilings: [],
    };
}

function stubView(): FilmstripViewController {
    return {
        element: document.createElement("div"),
        load: vi.fn(async () => {}),
        focus: vi.fn(),
        setSelectedBoard: vi.fn(),
        cellsAt: vi.fn(() => ({})),
        paintings: vi.fn(() => new Map()),
        drawings: vi.fn(() => ({ paintings: new Map(), undoable: [], redoable: [] })),
        runAt: vi.fn(() => "board" as const),
        isEndless: vi.fn(() => false),
        openEndless: vi.fn(),
        drawBoard: vi.fn(() => true),
        revealCells: vi.fn(),
        seek: vi.fn(),
        handleToolKey: vi.fn(() => false),
        clearPaintings: vi.fn(),
        undoPainting: vi.fn(() => false),
        redoPainting: vi.fn(() => false),
        setManagementBusy: vi.fn(),
        setManagementBlocked: vi.fn(),
        refreshAddControl: vi.fn(),
        removeBoard: vi.fn(() => true),
        currentFrameIndex: vi.fn(() => 0),
        setHeroToolbelt: vi.fn(),
        openReplacePicker: vi.fn(() => true),
        closeTilingPicker: vi.fn(() => false),
        detachPlayer: vi.fn(),
        dispose: vi.fn(),
    };
}

function presentation(view = stubView()) {
    const createView = vi.fn(() => view);
    return {
        controller: createCompareFilmstripPresentation(createView),
        createView,
        view,
    };
}

describe("compare filmstrip presentation", () => {
    it("creates and reuses the filmstrip view only when a result is loaded", async () => {
        const { controller, createView, view } = presentation();
        const [element, load] = controller;

        expect(createView).not.toHaveBeenCalled();
        expect(element.querySelector(".compare-stage-hero")?.getAttribute("hidden")).toBeNull();

        await load(filmstrip(), { autoplay: true });
        expect(createView).toHaveBeenCalledOnce();
        expect(element.lastElementChild).toBe(view.element);
        expect(view.load).toHaveBeenLastCalledWith(filmstrip(), { autoplay: true });

        await load(filmstrip(), { preserveBoards: true });
        expect(createView).toHaveBeenCalledOnce();
        expect(view.load).toHaveBeenLastCalledWith(filmstrip(), { preserveBoards: true });
    });

    it("coordinates hero and loading states", async () => {
        const { controller, view } = presentation();
        const [element, load, showHero, setLoading] = controller;

        await load(filmstrip());
        showHero(true);
        expect(view.element.hidden).toBe(true);
        showHero(false);
        expect(view.element.hidden).toBe(false);

        setLoading("Updating comparison...");
        expect(element.classList.contains("is-loading")).toBe(true);
        expect(element.querySelector(".compare-wall-loading-text")?.textContent).toBe(
            "Updating comparison...",
        );
        setLoading(null);
        expect(element.classList.contains("is-loading")).toBe(false);
    });
});
