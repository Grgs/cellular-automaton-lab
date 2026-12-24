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

const cards = () => [...document.querySelectorAll<HTMLElement>(".compare-atlas-card")];
const card = (geometry: string) =>
    document.querySelector<HTMLElement>(`.compare-atlas-card[data-geometry="${geometry}"]`);
const pick = (geometry: string) =>
    card(geometry)!.querySelector<HTMLButtonElement>(".compare-atlas-pick")!;
const look = (geometry: string) =>
    card(geometry)!.querySelector<HTMLButtonElement>(".compare-atlas-look")!;
const closeView = () => document.querySelector<HTMLElement>(".compare-atlas-close")!;
const closeName = () => closeView().querySelector("h3")?.textContent;
const closeButton = (text: string) =>
    [...closeView().querySelectorAll("button")].find(({ textContent }) => textContent === text)!;
const escape = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
const chips = () =>
    [...document.querySelectorAll(".compare-atlas-tray .compare-atlas-chip")].map(
        ({ textContent }) => textContent,
    );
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
        expect(pick("square").getAttribute("aria-pressed")).toBe("true");
        const before = chips();

        pick("square").click();
        expect(pick("square").getAttribute("aria-pressed")).toBe("false");
        expect(chips()).toEqual(before.filter((chip) => !chip?.startsWith("Square")));

        pick("square").click();
        expect(pick("square").getAttribute("aria-pressed")).toBe("true");
        expect(chips()).toHaveLength(before.length);
        handle.dispose();
    });

    it("shows one tiling large without touching the wall, and goes back to it", async () => {
        const { handle } = await openAtlas();
        const before = chips();
        const order = cards().map(({ dataset }) => dataset.geometry!);

        look(order[0]!).click();
        expect(closeView().hidden).toBe(false);
        expect(closeName()).toBe(
            card(order[0]!)!.querySelector(".compare-atlas-name")?.textContent,
        );
        expect(closeView().textContent).toContain("Gone at 1");
        expect(document.querySelector<HTMLElement>(".compare-atlas-scroll")?.inert).toBe(true);
        expect(chips()).toEqual(before);

        // Turning past the first one goes round to the last.
        closeButton("‹").click();
        const last = order.at(-1)!;
        expect(closeName()).toBe(card(last)!.querySelector(".compare-atlas-name")?.textContent);

        // Escape goes back one step at a time.
        escape();
        expect(closeView().hidden).toBe(true);
        expect(atlas().hidden).toBe(false);
        expect(document.activeElement).toBe(look(last));
        escape();
        expect(atlas().hidden).toBe(true);
        handle.dispose();
    });

    it("puts the tiling looked at on the wall and takes it off", async () => {
        const { handle } = await openAtlas();
        look("square").click();
        closeButton("Take off the wall").click();
        expect(pick("square").getAttribute("aria-pressed")).toBe("false");
        closeButton("Put on the wall").click();
        expect(pick("square").getAttribute("aria-pressed")).toBe("true");
        handle.dispose();
    });

    it("opens the tiling looked at in the Lab, on the wall or not", async () => {
        const { handle } = await openAtlas();
        const hero = () => document.querySelector(".compare-filmstrip-board.is-hero");
        look("square").click();
        closeButton("Open in the Lab").click();
        expect(atlas().hidden).toBe(true);
        expect(hero()?.textContent).toContain("Square");
        expect(window.location.hash).toContain("focus=square");

        openButton().click();
        const absent = cards().find((each) => !each.classList.contains("is-on-wall"))!;
        const geometry = absent.dataset.geometry!;
        look(geometry).click();
        closeButton("Open in the Lab").click();
        await vi.waitFor(() => expect(window.location.hash).toContain(`focus=${geometry}`));
        await vi.waitFor(() => expect(hero()?.textContent).not.toContain("Square"));
        expect(document.querySelectorAll(".compare-filmstrip-board.is-hero")).toHaveLength(1);
        handle.dispose();
    });

    it("asks what to swap out when the wall is full, and swaps only that", async () => {
        vi.stubGlobal("innerWidth", 480);
        const { handle } = await openAtlas();
        const swaps = () => document.querySelector<HTMLElement>(".compare-atlas-close-swaps")!;
        const onWall = () =>
            cards()
                .filter((each) => each.classList.contains("is-on-wall"))
                .map(({ dataset }) => dataset.geometry!);
        const absent = () => cards().find((each) => !each.classList.contains("is-on-wall"))!;
        while (onWall().length < 4) {
            pick(absent().dataset.geometry!).click();
        }
        const before = onWall();
        const geometry = absent().dataset.geometry!;

        look(geometry).click();
        const open = closeButton("Open in the Lab");
        expect(open.getAttribute("aria-disabled")).toBe("false");
        expect(swaps().hidden).toBe(true);
        expect(closeButton("Put on the wall").getAttribute("aria-disabled")).toBe("true");

        open.click();
        expect(swaps().hidden).toBe(false);
        expect(swaps().querySelectorAll("button")).toHaveLength(4);
        expect(document.activeElement).toBe(swaps().querySelector("button"));
        expect(onWall()).toEqual(before);

        // Escape takes back the question, and nothing else.
        escape();
        expect(swaps().hidden).toBe(true);
        expect(closeView().hidden).toBe(false);
        expect(document.activeElement).toBe(open);

        open.click();
        closeButton("Square").click();
        expect(atlas().hidden).toBe(true);
        await vi.waitFor(() =>
            expect(document.querySelectorAll(".compare-filmstrip-board.is-hero")).toHaveLength(1),
        );
        expect(window.location.hash).toContain(`focus=${geometry}`);
        expect(document.querySelectorAll(".compare-filmstrip-board")).toHaveLength(4);
        expect(onWall()).toHaveLength(4);
        openButton().click();
        expect(new Set(onWall())).toEqual(
            new Set([...before.filter((each) => each !== "square"), geometry]),
        );
        handle.dispose();
        vi.unstubAllGlobals();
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
