import { describe, expect, it, vi } from "vitest";

import {
    bootstrapData,
    clickButton,
    fakeBackend,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";
import type { FilmstripRequest } from "../types/domain.js";
import type { SimulationBackend } from "../types/backend.js";
import { describeFate } from "./compare-atlas.js";

const cards = () => [...document.querySelectorAll<HTMLButtonElement>(".compare-atlas-card")];
const card = (geometry: string) =>
    document.querySelector<HTMLButtonElement>(`.compare-atlas-card[data-geometry="${geometry}"]`);
const chips = () =>
    [...document.querySelectorAll(".compare-atlas-chip")].map(({ textContent }) => textContent);
const atlas = () => document.querySelector<HTMLElement>(".compare-atlas")!;
const openButton = () => document.querySelector<HTMLButtonElement>(".compare-tilings-open")!;

async function openAtlas(refuse?: string) {
    const { mountComparePanel } = await import("./compare-panel.js");
    const { backend } = fakeBackend();
    const { topology_spec } = await backend.previewTopology({
        geometry: "square",
        width: 16,
        height: 16,
    });
    const requestFilmstrip = vi.fn(async (request: FilmstripRequest) => {
        if (request.geometries?.length === 1 && request.geometries[0] === refuse) {
            throw new Error("offline");
        }
        return {
            rule_name: request.rule ?? "conway",
            seed: "1",
            traversal: "bfs",
            frame_count: 1,
            grid_size: 16,
            tilings: (request.geometries ?? []).map((geometry) => ({
                geometry,
                label: geometry,
                family: "regular",
                topology_spec,
                frames: [{ "c:1:1": 1 }],
            })),
        };
    });
    const handle = mountComparePanel({
        openOnMount: true,
        backend: { ...backend, requestFilmstrip } as unknown as SimulationBackend,
        bootstrapData: bootstrapData(),
    });
    await vi.waitFor(() =>
        expect(
            document.querySelector('select[aria-label="Comparison rule"]')?.textContent,
        ).toContain("Conway"),
    );
    clickButton("Run comparison");
    await vi.waitFor(() =>
        expect(document.querySelectorAll(".compare-filmstrip-board").length).toBeGreaterThan(1),
    );
    openButton().click();
    await vi.waitFor(() =>
        expect(document.querySelector(".compare-atlas-scroll")?.getAttribute("aria-busy")).toBe(
            "false",
        ),
    );
    return { handle, requestFilmstrip };
}

describe("the atlas", () => {
    useComparePanelEnvironment();

    it("puts each ending into words", () => {
        expect(describeFate({ kind: "changing" })).toBe("Still changing at 60");
        expect(describeFate({ kind: "left", generation: 24 })).toBe("Out of view at 24");
        expect(describeFate({ kind: "settled", generation: 3, period: 1 })).toBe("Frozen from 3");
        expect(describeFate({ kind: "settled", generation: 3, period: 2 })).toBe(
            "Repeats every 2 from 3",
        );
        expect(describeFate({ kind: "extinct", generation: 4 })).toBe("Gone at 4");
    });

    it("runs every tiling and sorts them by what happens", async () => {
        const { handle, requestFilmstrip } = await openAtlas();

        expect(atlas().hidden).toBe(false);
        expect(openButton().getAttribute("aria-expanded")).toBe("true");
        // One live cell alone dies at once, on every tiling.
        const shown = [
            ...document.querySelectorAll<HTMLElement>(".compare-atlas-group:not([hidden])"),
        ];
        expect(shown.map((group) => group.getAttribute("aria-label"))).toEqual(["Dies out"]);
        expect(cards().length).toBeGreaterThan(5);
        expect(cards().every((each) => each.textContent?.includes("Gone at 1"))).toBe(true);

        // Opening it again shows the same run.
        const requests = requestFilmstrip.mock.calls.length;
        openButton().click();
        expect(atlas().hidden).toBe(true);
        openButton().click();
        expect(requestFilmstrip).toHaveBeenCalledTimes(requests);
        handle.dispose();
    });

    it("puts tilings on the wall and takes them off", async () => {
        const { handle } = await openAtlas();
        expect(card("square")?.getAttribute("aria-pressed")).toBe("true");
        const before = chips();

        card("square")?.click();
        expect(card("square")?.getAttribute("aria-pressed")).toBe("false");
        expect(chips()).toEqual(before.filter((chip) => !chip?.startsWith("Square")));

        card("square")?.click();
        expect(card("square")?.getAttribute("aria-pressed")).toBe("true");
        expect(chips()).toHaveLength(before.length);
        handle.dispose();
    });

    it("filters by name", async () => {
        const { handle } = await openAtlas();
        const search = document.querySelector<HTMLInputElement>(".compare-atlas-search")!;
        search.value = "penrose";
        search.dispatchEvent(new Event("input"));
        expect(cards().map(({ dataset }) => dataset.geometry)).toHaveLength(1);
        search.value = "nothing like this";
        search.dispatchEvent(new Event("input"));
        expect(cards()).toHaveLength(0);
        expect(document.querySelector<HTMLElement>(".compare-atlas-nothing")?.hidden).toBe(false);
        handle.dispose();
    });

    it("says which tilings could not be loaded, and keeps the rest", async () => {
        const { handle } = await openAtlas("square");
        expect(card("square")?.textContent).toContain("Could not be loaded");
        expect(document.querySelector(".compare-atlas-progress")?.textContent).toBe(
            "1 could not be loaded",
        );
        handle.dispose();
    });

    it("closes with Escape and gives the focus back", async () => {
        const { handle } = await openAtlas();
        expect(document.activeElement?.textContent).toBe("All tilings");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        expect(atlas().hidden).toBe(true);
        expect(document.activeElement).toBe(openButton());
        handle.dispose();
    });
});
