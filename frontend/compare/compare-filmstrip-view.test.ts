import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFilmstripView, type FilmstripViewController } from "./compare-filmstrip-view.js";
import { SETTLED_TICKS } from "./filmstrip-player.js";
import { tiledPreview, tiledSetup } from "../test-helpers/tiled-board.js";
import {
    createFilmstripTransport,
    type FilmstripTransportController,
    type IntervalScheduler,
} from "./compare-transport.js";
import type { SimulationBackend } from "../types/backend.js";
import type {
    SeedFilmstripResult,
    TopologyFilmstrip,
    TopologyOption,
    TopologyPreview,
    TopologySpec,
} from "../types/domain.js";

function topologySpec(): TopologySpec {
    return {
        tiling_family: "square",
        adjacency_mode: "edge",
        sizing_mode: "grid",
        width: 2,
        height: 2,
        patch_depth: 0,
    };
}

/** A 2×2 square board whose cell ids (a..d) match the filmstrip frame keys. */
function squarePreview(): TopologyPreview {
    const ids = ["a", "b", "c", "d"];
    return {
        topology_revision: "t",
        center: { x: 1, y: 1 },
        neighbors: [
            [1, 2],
            [0, 3],
            [0, 3],
            [1, 2],
        ],
        topology_spec: topologySpec(),
        cells: ids.map((id, index) => ({
            id,
            kind: "square",
            center: { x: (index % 2) + 0.5, y: Math.floor(index / 2) + 0.5 },
            vertices: [
                { x: index % 2, y: Math.floor(index / 2) },
                { x: (index % 2) + 1, y: Math.floor(index / 2) },
                { x: (index % 2) + 1, y: Math.floor(index / 2) + 1 },
                { x: index % 2, y: Math.floor(index / 2) + 1 },
            ],
        })),
    };
}

/** A strip two cells wide, whose copies are 8 rows apart; every other tiling never repeats. */
async function repeatingSquare({ geometry }: { geometry: string }): Promise<TopologyPreview> {
    if (geometry !== "square") {
        return squarePreview();
    }
    const places = Array.from({ length: 32 }, (_, index): [number, number, number] => [
        0,
        index % 2,
        Math.floor(index / 2),
    ]);
    return {
        ...squarePreview(),
        center: { x: 1, y: 8 },
        topology_spec: { ...topologySpec(), width: 2, height: 16 },
        cells: places.map(([, x, y]) => ({
            id: `${x}:${y}`,
            kind: "square",
            center: { x: x + 0.5, y: y + 0.5 },
            vertices: [
                { x, y },
                { x: x + 1, y },
                { x: x + 1, y: y + 1 },
                { x, y: y + 1 },
            ],
        })),
        neighbors: places.map(() => []),
        repeats: {
            places,
            unit: [1, 1],
            tiles: 1,
            shifted: false,
            skew: 0,
            checkerboard: false,
        },
    };
}

/** Squares that also count corner neighbors, so that a glider travels. */
async function gliderSquare(): Promise<TopologyPreview> {
    const size = 16;
    const places = Array.from({ length: size * size }, (_, index): [number, number, number] => [
        0,
        index % size,
        Math.floor(index / size),
    ]);
    const preview = await repeatingSquare({ geometry: "square" });
    return {
        ...preview,
        topology_spec: { ...topologySpec(), width: size, height: size },
        cells: places.map(([, x, y]) => ({
            id: `${x}:${y}`,
            kind: "square",
            center: { x: x + 0.5, y: y + 0.5 },
            vertices: [
                { x, y },
                { x: x + 1, y },
                { x: x + 1, y: y + 1 },
                { x, y: y + 1 },
            ],
        })),
        neighbors: places.map(([, x, y]) =>
            places.flatMap(([, otherX, otherY], index) =>
                Math.max(Math.abs(x - otherX), Math.abs(y - otherY)) === 1 ? [index] : [],
            ),
        ),
        repeats: { ...preview.repeats!, places },
    };
}

function tiling(geometry: string, frames: Record<string, number>[]): TopologyFilmstrip {
    return {
        geometry,
        tiling_family: "square",
        family: "regular",
        cell_count: 4,
        topology_spec: topologySpec(),
        frames,
        extinction_step: null,
        period: null,
        note: null,
    };
}

function filmstrip(tilings: TopologyFilmstrip[], frameCount: number): SeedFilmstripResult {
    return {
        rule_name: "conway",
        seed: "1100",
        traversal: "bfs",
        frame_count: frameCount,
        grid_size: 2,
        tilings,
    };
}

function manualScheduler(): {
    scheduler: IntervalScheduler;
    tick(): void;
    active(): number;
} {
    const handlers = new Map<number, () => void>();
    let nextId = 1;
    return {
        scheduler: {
            setInterval(handler: () => void): number {
                const id = nextId++;
                handlers.set(id, handler);
                return id;
            },
            clearInterval(id: number): void {
                handlers.delete(id);
            },
        },
        tick(): void {
            for (const handler of [...handlers.values()]) {
                handler();
            }
        },
        active(): number {
            return handlers.size;
        },
    };
}

function deferred<T>(): {
    promise: Promise<T>;
    resolve(value: T): void;
} {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((next) => {
        resolve = next;
    });
    return { promise, resolve };
}

function stubBackend(previewTopology: SimulationBackend["previewTopology"]): SimulationBackend {
    return {
        getRules: async () => ({ rules: [] }),
        getCellCounts: async () => ({}),
        requestFilmstrip: async () => filmstrip([tiling("square", [{}])], 1),
        previewTopology,
    };
}

interface Harness {
    view: FilmstripViewController;
    transport: FilmstripTransportController;
    clock: ReturnType<typeof manualScheduler>;
}

/** Build a view wired to a real transport (both mounted so controls are queryable). */
function mountView(
    options: {
        addControlHome?: HTMLElement;
        whyDoesNotFit?: (geometry: string, replacing?: string) => string | null;
        wallLimit?: () => string;
        isTilingAvailable?: (geometry: string) => boolean;
        onAddBoard?: (geometry: string) => void;
        onFocusChange?: (geometry: string | null) => void;
        onReplaceBoard?: (previousGeometry: string, nextGeometry: string) => void;
        onPaintingChange?: (geometry: string) => void;
        onApplyToAll?: (geometry: string) => void;
        previewTopology?: SimulationBackend["previewTopology"];
        tilingOptions?: readonly TopologyOption[];
    } = {},
): Harness {
    const backend = stubBackend(options.previewTopology ?? (async () => squarePreview()));
    const clock = manualScheduler();
    const transport = createFilmstripTransport({ scheduler: clock.scheduler });
    const view = createFilmstripView({
        backend,
        transport,
        ...(options.addControlHome ? { addControlHome: options.addControlHome } : {}),
        ...(options.whyDoesNotFit ? { whyDoesNotFit: options.whyDoesNotFit } : {}),
        ...(options.wallLimit ? { wallLimit: options.wallLimit } : {}),
        ...(options.isTilingAvailable ? { isTilingAvailable: options.isTilingAvailable } : {}),
        ...(options.onAddBoard ? { onAddBoard: options.onAddBoard } : {}),
        ...(options.onFocusChange ? { onFocusChange: options.onFocusChange } : {}),
        ...(options.onReplaceBoard ? { onReplaceBoard: options.onReplaceBoard } : {}),
        ...(options.onPaintingChange ? { onPaintingChange: options.onPaintingChange } : {}),
        ...(options.onApplyToAll ? { onApplyToAll: options.onApplyToAll } : {}),
        ...(options.tilingOptions ? { tilingOptions: options.tilingOptions } : {}),
    });
    document.body.append(transport.element, view.element);
    return { view, transport, clock };
}

function twoBoardFilmstrip(): SeedFilmstripResult {
    return filmstrip(
        [tiling("square", [{ a: 1 }, { b: 1 }]), tiling("hex", [{ a: 1 }, { c: 1 }])],
        2,
    );
}

function pickerOption(value: string, label: string): TopologyOption {
    return {
        value,
        label,
        group: "Test tilings",
        order: 0,
        family: "regular",
        previewKey: value,
        renderKind: "square",
        sizingMode: "grid",
        searchWords: [],
    };
}

function captionFor(view: FilmstripViewController, geometry: string): HTMLButtonElement {
    return boardFor(view, geometry).querySelector<HTMLButtonElement>(
        ".compare-filmstrip-board-chrome",
    )!;
}

function boardFor(view: FilmstripViewController, geometry: string): HTMLElement {
    const board = [...view.element.querySelectorAll<HTMLElement>(".compare-filmstrip-board")].find(
        (node) => node.querySelector(".compare-filmstrip-label")?.textContent === geometry,
    );
    if (!board) {
        throw new Error(`missing board: ${geometry}`);
    }
    return board;
}

function liveCount(view: FilmstripViewController): number {
    return view.element.querySelectorAll(".compare-filmstrip-slot polygon.is-live").length;
}

function counterText(): string | null {
    return document.querySelector(".compare-filmstrip-counter")?.textContent ?? null;
}

function transportButton(title: string): HTMLButtonElement {
    const button = document.querySelector<HTMLButtonElement>(
        `.compare-filmstrip-btn[title="${title}"]`,
    );
    if (!button) {
        throw new Error(`missing transport button: ${title}`);
    }
    return button;
}

describe("createFilmstripView", () => {
    afterEach(() => {
        document.body.innerHTML = "";
    });

    it("renders one board per tiling showing the seed frame", async () => {
        const { view } = mountView();

        await view.load(filmstrip([tiling("square", [{ a: 1, b: 1 }, { c: 1 }, {}])], 3));

        expect(view.element.querySelectorAll(".compare-filmstrip-board")).toHaveLength(1);
        expect(liveCount(view)).toBe(2); // frame 0: a, b
        expect(counterText()).toBe("gen 0");
    });

    it("labels the transport and board list for assistive technology", async () => {
        const { view, transport } = mountView();

        await view.load(filmstrip([tiling("square", [{ a: 1 }])], 1));

        expect(view.element.getAttribute("role")).toBe("region");
        expect(view.element.getAttribute("aria-label")).toBe("Synchronized side-by-side filmstrip");
        expect(transport.element.getAttribute("role")).toBe("group");
        expect(transport.element.getAttribute("aria-label")).toBe("Filmstrip playback controls");
        expect(view.element.querySelector(".compare-filmstrip-boards")?.getAttribute("role")).toBe(
            "list",
        );
        expect(view.element.querySelector(".compare-filmstrip-board")?.getAttribute("role")).toBe(
            "listitem",
        );
        expect(
            view.element
                .querySelector<HTMLElement>(".compare-filmstrip-board-chrome")
                ?.getAttribute("aria-label"),
        ).toBe("square: enlarge this board");
        expect(
            transport.element
                .querySelector<HTMLButtonElement>('.compare-filmstrip-btn[title="Play / pause"]')
                ?.getAttribute("aria-label"),
        ).toBe("Play / pause");
    });

    it("labels boards with the friendly catalog label, geometry key as fallback", async () => {
        const { view } = mountView();

        await view.load(
            filmstrip(
                [
                    { ...tiling("penrose-p3-rhombs", [{ a: 1 }]), label: "Penrose P3 Rhombs" },
                    tiling("hex", [{ a: 1 }]),
                ],
                1,
            ),
        );

        const labels = [...view.element.querySelectorAll(".compare-filmstrip-label")].map(
            (node) => node.textContent,
        );
        expect(labels).toEqual(["Penrose P3 Rhombs", "hex"]);
        expect(
            view.element
                .querySelector<HTMLElement>(".compare-filmstrip-board-chrome")
                ?.getAttribute("aria-label"),
        ).toBe("Penrose P3 Rhombs: enlarge this board");
    });

    it("keeps board tiles free of mutation controls and marks the selected board", async () => {
        const { view } = mountView();

        await view.load(
            filmstrip(
                [
                    tiling("square", [{ a: 1 }]),
                    tiling("hex", [{ a: 1 }]),
                    tiling("tri", [{ a: 1 }]),
                ],
                1,
            ),
        );
        expect(view.element.querySelectorAll(".compare-filmstrip-remove")).toHaveLength(0);
        expect(view.element.querySelectorAll("button.compare-filmstrip-label")).toHaveLength(0);

        view.setSelectedBoard("hex");
        const boards = view.element.querySelectorAll<HTMLElement>(".compare-filmstrip-board");
        expect(boards[0]?.classList.contains("is-selected")).toBe(false);
        expect(boards[1]?.classList.contains("is-selected")).toBe(true);
        expect(boards[1]?.getAttribute("aria-current")).toBe("true");
    });

    it("removeBoard drops a slot in place, keeps the clock, and unfocuses the hero", async () => {
        const { view } = mountView();
        await view.load(
            filmstrip(
                [
                    tiling("square", [{ a: 1 }, { b: 1 }, { c: 1 }]),
                    tiling("hex", [{ a: 1 }, { b: 1 }, { c: 1 }]),
                    tiling("tri", [{ a: 1 }, { b: 1 }, { c: 1 }]),
                ],
                3,
            ),
            { initialFrame: 1 },
        );
        view.focus("hex");
        expect(view.currentFrameIndex()).toBe(1);
        const survivor = view.element.querySelectorAll<HTMLElement>(".compare-filmstrip-board")[1];

        // Removing a non-hero board drops just its slot; the clock and the hero
        // are untouched, including the survivor's DOM identity.
        expect(view.removeBoard("square")).toBe(true);
        expect(view.element.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        expect(view.element.querySelector(".compare-filmstrip-board")).toBe(survivor);
        expect(view.element.querySelector('[aria-label="Remove square from the wall"]')).toBeNull();
        expect(view.currentFrameIndex()).toBe(1);
        expect(view.element.querySelector(".compare-filmstrip-board.is-hero")).not.toBeNull();

        // Removing the hero returns to the gallery.
        expect(view.removeBoard("hex")).toBe(true);
        expect(view.element.querySelector(".compare-filmstrip-board.is-hero")).toBeNull();
        expect(view.element.querySelectorAll(".compare-filmstrip-board")).toHaveLength(1);

        // A geometry no longer on the wall is a no-op.
        expect(view.removeBoard("square")).toBe(false);
    });

    it("restores keyboard focus after board-chrome and hero-toolbelt removal", async () => {
        const { view } = mountView();
        await view.load(
            filmstrip(
                [
                    tiling("square", [{ a: 1 }]),
                    tiling("hex", [{ a: 1 }]),
                    tiling("tri", [{ a: 1 }]),
                    tiling("penrose", [{ a: 1 }]),
                ],
                1,
            ),
        );

        captionFor(view, "square").focus();
        expect(view.removeBoard("square")).toBe(true);
        expect(document.activeElement).toBe(captionFor(view, "hex"));

        view.focus("hex");
        const toolbelt = document.createElement("div");
        const removeFromHero = document.createElement("button");
        toolbelt.append(removeFromHero);
        view.setHeroToolbelt(toolbelt);
        removeFromHero.focus();
        expect(view.removeBoard("hex")).toBe(true);

        const successor = captionFor(view, "tri");
        expect(document.activeElement).toBe(successor);
        expect(successor.getAttribute("aria-label")).toContain("tri");
    });

    it("keeps the focus on the board when its tools leave with the enlarged view", async () => {
        const { view } = mountView();
        await view.load(twoBoardFilmstrip());
        const toolbelt = document.createElement("div");
        const back = document.createElement("button");
        back.addEventListener("click", () => view.focus(null));
        toolbelt.append(back);
        view.setHeroToolbelt(toolbelt);
        view.focus("hex");

        back.focus();
        back.click();
        expect(document.activeElement).toBe(captionFor(view, "hex"));
    });

    it("puts the add control in the home it is given and takes it away again", async () => {
        const home = document.createElement("div");
        document.body.append(home);
        const { view } = mountView({
            onAddBoard: vi.fn(),
            tilingOptions: [pickerOption("square", "Square")],
            addControlHome: home,
        });
        await view.load(twoBoardFilmstrip());
        expect(home.querySelector(".compare-filmstrip-add")).not.toBeNull();
        view.dispose();
        expect(home.childElementCount).toBe(0);
    });

    it("closes an open Add picker during removal and reopens it on the first activation", async () => {
        const { view } = mountView({
            onAddBoard: vi.fn(),
            tilingOptions: [
                pickerOption("square", "Square"),
                pickerOption("hex", "Hexagonal"),
                pickerOption("tri", "Triangular"),
                pickerOption("penrose", "Penrose"),
            ],
        });
        await view.load(
            filmstrip(
                [
                    tiling("square", [{ a: 1 }]),
                    tiling("hex", [{ a: 1 }]),
                    tiling("tri", [{ a: 1 }]),
                ],
                1,
            ),
        );

        const addButton = view.element.querySelector<HTMLButtonElement>(".compare-filmstrip-add");
        addButton?.click();
        expect(
            document.activeElement?.classList.contains("compare-board-tiling-picker-search"),
        ).toBe(true);

        expect(view.removeBoard("square")).toBe(true);
        expect(view.element.querySelector(".compare-board-tiling-picker")).toBeNull();
        expect(view.element.querySelector(".compare-filmstrip-add")).toBe(addButton);
        expect(document.activeElement).toBe(addButton);

        addButton?.click();
        expect(view.element.querySelector(".compare-board-tiling-picker")).not.toBeNull();
        expect(
            document.activeElement?.classList.contains("compare-board-tiling-picker-search"),
        ).toBe(true);
    });

    it("opens a searchable in-wall picker and adds an available tiling", async () => {
        const added: string[] = [];
        const { view } = mountView({
            onAddBoard: (geometry) => added.push(geometry),
            tilingOptions: [
                pickerOption("square", "Square"),
                pickerOption("hex", "Hexagonal"),
                pickerOption("tri", "Triangular"),
            ],
        });

        await view.load(twoBoardFilmstrip());

        const addButton = view.element.querySelector<HTMLButtonElement>(".compare-filmstrip-add");
        expect(addButton?.disabled).toBe(false);
        expect(view.element.querySelectorAll(".compare-filmstrip-board")).toHaveLength(2);
        addButton?.click();

        const search = view.element.querySelector<HTMLInputElement>(
            ".compare-board-tiling-picker-search",
        );
        expect(document.activeElement).toBe(search);
        expect(
            [...view.element.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice")]
                .filter((choice) => choice.disabled)
                .map((choice) => choice.textContent),
        ).toEqual(["SquareTest tilings", "HexagonalTest tilings"]);

        search!.value = "tri";
        search?.dispatchEvent(new Event("input", { bubbles: true }));
        const choices = view.element.querySelectorAll<HTMLButtonElement>(
            ".compare-board-tiling-choice",
        );
        expect(choices).toHaveLength(1);
        expect(choices[0]?.textContent).toContain("Triangular");
        choices[0]?.click();
        expect(added).toEqual(["tri"]);
        expect(view.element.querySelector(".compare-board-tiling-picker")).toBeNull();

        const { view: plainView } = mountView();
        await plainView.load(twoBoardFilmstrip());
        expect(plainView.element.querySelector(".compare-filmstrip-add")).toBeNull();
    });

    it("opens replacement from the selected action with focused search and truthful choices", async () => {
        const replaced: Array<[string, string]> = [];
        const { view } = mountView({
            onReplaceBoard: (previousGeometry, nextGeometry) =>
                replaced.push([previousGeometry, nextGeometry]),
            isTilingAvailable: (geometry) => geometry !== "penrose",
            tilingOptions: [
                pickerOption("square", "Square"),
                pickerOption("hex", "Hexagonal"),
                pickerOption("tri", "Triangular"),
                pickerOption("penrose", "Penrose"),
            ],
        });
        await view.load(twoBoardFilmstrip());

        expect(view.openReplacePicker("hex", view.element)).toBe(true);
        const search = view.element.querySelector<HTMLInputElement>(
            ".compare-board-tiling-picker-search",
        );
        expect(document.activeElement).toBe(search);

        const choice = (text: string) =>
            [
                ...view.element.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice"),
            ].find((button) => button.textContent?.includes(text));
        expect(choice("Square")?.disabled).toBe(true);
        expect(choice("Square")?.title).toContain("already on the wall");
        expect(choice("Hexagonal")?.disabled).toBe(true);
        expect(choice("Hexagonal")?.title).toContain("current tiling");
        expect(choice("Penrose")?.disabled).toBe(true);
        expect(choice("Penrose")?.title).toContain("incompatible");

        choice("Triangular")?.click();
        expect(replaced).toEqual([["hex", "tri"]]);
    });

    it("disables in-wall adding with a visible capacity explanation", async () => {
        let hasCapacity = false;
        const { view } = mountView({
            onAddBoard: vi.fn(),
            whyDoesNotFit: () => (hasCapacity ? null : "too large"),
            wallLimit: () => "The wall holds up to 25,000 cells.",
            tilingOptions: [
                pickerOption("square", "Square"),
                pickerOption("hex", "Hexagonal"),
                pickerOption("tri", "Triangular"),
            ],
        });
        await view.load(twoBoardFilmstrip());

        const addButton = view.element.querySelector<HTMLButtonElement>(".compare-filmstrip-add");
        expect(addButton?.disabled).toBe(true);
        expect(addButton?.title).toBe("No other tiling fits. The wall holds up to 25,000 cells.");

        hasCapacity = true;
        view.refreshAddControl();
        expect(
            view.element.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.disabled,
        ).toBe(false);
    });

    it("says in the picker which tilings the wall has no room for", async () => {
        const { view } = mountView({
            onAddBoard: vi.fn(),
            onReplaceBoard: vi.fn(),
            // The triangles fit only in the square board's place.
            whyDoesNotFit: (geometry, replacing) =>
                geometry === "tri" && replacing !== "square" ? "too large" : null,
            tilingOptions: [
                pickerOption("square", "Square"),
                pickerOption("hex", "Hexagonal"),
                pickerOption("tri", "Triangular"),
                pickerOption("cairo", "Cairo"),
            ],
        });
        await view.load(twoBoardFilmstrip());
        const choice = (label: string) =>
            [...document.querySelectorAll<HTMLButtonElement>(".compare-board-tiling-choice")].find(
                (button) => button.textContent?.includes(label),
            );

        view.element.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.click();
        expect(choice("Cairo")?.disabled).toBe(false);
        expect(choice("Triangular")?.disabled).toBe(true);
        expect(choice("Triangular")?.title).toBe("too large");

        view.openReplacePicker("square", view.element);
        expect(choice("Triangular")?.disabled).toBe(false);
    });

    it("keeps add and the selected-board picker truthful while a wall rebuild is busy", async () => {
        const added: string[] = [];
        const replaced: Array<[string, string]> = [];
        const { view } = mountView({
            onAddBoard: (geometry) => added.push(geometry),
            onReplaceBoard: (previousGeometry, nextGeometry) =>
                replaced.push([previousGeometry, nextGeometry]),
            tilingOptions: [
                pickerOption("square", "Square"),
                pickerOption("hex", "Hexagonal"),
                pickerOption("tri", "Triangular"),
                pickerOption("penrose", "Penrose"),
            ],
        });
        await view.load(
            filmstrip(
                [
                    tiling("square", [{ a: 1 }]),
                    tiling("hex", [{ a: 1 }]),
                    tiling("tri", [{ a: 1 }]),
                ],
                1,
            ),
        );

        view.setManagementBusy(true);

        const addButton = view.element.querySelector<HTMLButtonElement>(".compare-filmstrip-add");
        expect(addButton?.disabled).toBe(true);
        expect(addButton?.title).toBe("Wait for the wall update to finish");
        addButton?.click();
        expect(added).toEqual([]);

        expect(view.openReplacePicker("square", view.element)).toBe(true);
        const choices = view.element.querySelectorAll<HTMLButtonElement>(
            ".compare-board-tiling-choice",
        );
        expect([...choices].every((button) => button.disabled)).toBe(true);
        expect([...choices].every((button) => button.title.includes("Wait"))).toBe(true);
        choices[0]?.click();
        expect(replaced).toEqual([]);

        view.setManagementBusy(false);

        expect(
            view.element.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.disabled,
        ).toBe(false);
    });

    it("composes a persistent management block with busy state", async () => {
        const reason = "Retry the failed update before editing this wall";
        const { view } = mountView({
            onAddBoard: vi.fn(),
            onReplaceBoard: vi.fn(),
            tilingOptions: [
                pickerOption("square", "Square"),
                pickerOption("hex", "Hexagonal"),
                pickerOption("tri", "Triangular"),
            ],
        });
        await view.load(filmstrip([tiling("square", [{ a: 1 }]), tiling("hex", [{ a: 1 }])], 1));

        view.setManagementBlocked(reason);
        const addButton = view.element.querySelector<HTMLButtonElement>(".compare-filmstrip-add");
        expect(addButton?.disabled).toBe(true);
        expect(addButton?.title).toBe(reason);

        view.setManagementBusy(true);
        expect(addButton?.title).toBe("Wait for the wall update to finish");
        view.setManagementBusy(false);
        expect(addButton?.disabled).toBe(true);
        expect(addButton?.title).toBe(reason);

        view.setManagementBlocked(null);
        expect(addButton?.disabled).toBe(false);
    });

    it("advances every board in lockstep on each clock tick while playing", async () => {
        const { view, clock } = mountView();
        await view.load(
            filmstrip(
                [
                    tiling("square", [{ a: 1, b: 1 }, { c: 1 }, {}]),
                    tiling("hex", [{ a: 1 }, { b: 1, c: 1, d: 1 }, {}]),
                ],
                3,
            ),
        );

        expect(clock.active()).toBe(0); // starts paused
        transportButton("Play / pause").click();
        expect(clock.active()).toBe(1);

        clock.tick(); // -> gen 1
        // square: c (1 live); hex: b,c,d (3 live) => 4 total
        expect(liveCount(view)).toBe(4);
        expect(counterText()).toBe("gen 1");

        clock.tick();
        expect(liveCount(view)).toBe(0);
    });

    it("starts over once every board has settled", async () => {
        const { view, clock } = mountView();
        await view.load(filmstrip([tiling("square", [{ a: 1, b: 1 }, { c: 1 }])], 2));
        transportButton("Play / pause").click();

        // Extinct from generation 2, so settled from 3.
        for (let tick = 0; tick < 3 + SETTLED_TICKS - 1; tick += 1) {
            clock.tick();
        }
        expect(counterText()).toBe(`gen ${3 + SETTLED_TICKS - 1}`);
        clock.tick();
        expect(counterText()).toBe("gen 0");
        expect(liveCount(view)).toBe(2);
        expect(clock.active()).toBe(1); // still playing
    });

    it("starts over once every pattern has left its window", async () => {
        // A glider still on its way, but in a corner far outside the window.
        const cells = Array.from({ length: 40 * 40 }, (_, index) => {
            const [x, y] = [index % 40, Math.floor(index / 40)];
            return {
                id: `${x}:${y}`,
                kind: "square",
                center: { x: x + 0.5, y: y + 0.5 },
                vertices: [
                    { x, y },
                    { x: x + 1, y },
                    { x: x + 1, y: y + 1 },
                    { x, y: y + 1 },
                ],
            };
        });
        const gliderFarAway = { "1:0": 1, "2:1": 1, "0:2": 1, "1:2": 1, "2:2": 1 };
        const neighbors = cells.map((_, index) => {
            const [x, y] = [index % 40, Math.floor(index / 40)];
            return [-1, 0, 1].flatMap((dy) =>
                [-1, 0, 1].flatMap((dx) =>
                    (dx || dy) && x + dx >= 0 && x + dx < 40 && y + dy >= 0 && y + dy < 40
                        ? [(y + dy) * 40 + x + dx]
                        : [],
                ),
            );
        });
        const preview = { ...squarePreview(), cells, neighbors, center: { x: 20, y: 20 } };
        const size = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(130);
        const height = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(130);
        const { view, clock } = mountView({ previewTopology: async () => preview });
        await view.load(filmstrip([tiling("square", [gliderFarAway])], 1));
        size.mockRestore();
        height.mockRestore();

        transportButton("Play / pause").click();
        // Quiet from the seed on, which counts as the first tick.
        for (let tick = 1; tick < SETTLED_TICKS; tick += 1) {
            clock.tick();
        }
        // The glider is alive and moving, ten cells outside the window.
        expect(liveCount(view)).toBe(5);
        expect(view.element.querySelector(".compare-filmstrip-count")?.textContent).toBe(
            "out of view",
        );
        expect(counterText()).toBe(`gen ${SETTLED_TICKS - 1}`);
        clock.tick();
        expect(counterText()).toBe("gen 0");
    });

    it("autoplays after load when the autoplay option is set", async () => {
        const { view, clock } = mountView();

        await view.load(filmstrip([tiling("square", [{ a: 1 }, { b: 1 }])], 2), {
            autoplay: true,
        });

        expect(clock.active()).toBe(1); // playing without a manual click
        expect(transportButton("Play / pause").textContent).toBe("⏸ Pause");
    });

    it("rests on the requested initial frame, paused, when given initialFrame", async () => {
        const { view, clock } = mountView();

        await view.load(filmstrip([tiling("square", [{ a: 1 }, { b: 1 }, { c: 1 }])], 3), {
            initialFrame: 2,
        });

        expect(clock.active()).toBe(0); // paused
        expect(counterText()).toBe("gen 2");
    });

    it("does not apply playback options from a superseded async load", async () => {
        const firstPreview = deferred<TopologyPreview>();
        const previewTopology = vi.fn(async (): Promise<TopologyPreview> =>
            previewTopology.mock.calls.length === 1 ? firstPreview.promise : squarePreview(),
        );
        const { view, clock } = mountView({ previewTopology });

        const staleLoad = view.load(
            filmstrip([tiling("square", [{ a: 1 }, { b: 1 }, { c: 1 }])], 3),
            { autoplay: true, initialFrame: 2 },
        );
        await vi.waitFor(() => expect(previewTopology).toHaveBeenCalledTimes(1));

        await view.load(filmstrip([tiling("hex", [{ a: 1 }, { b: 1 }])], 2));
        expect(counterText()).toBe("gen 0");
        expect(clock.active()).toBe(0);

        firstPreview.resolve(squarePreview());
        await staleLoad;

        expect(counterText()).toBe("gen 0");
        expect(clock.active()).toBe(0);
        expect(boardFor(view, "hex")).toBeTruthy();
    });

    it("supports manual step, seek and reset which pause playback", async () => {
        const { view, clock } = mountView();
        await view.load(filmstrip([tiling("square", [{ a: 1, b: 1 }, { c: 1 }, { d: 1 }])], 3));

        transportButton("Play / pause").click();
        expect(clock.active()).toBe(1);
        transportButton("Step forward one generation").click();
        expect(clock.active()).toBe(0); // manual control pauses
        expect(liveCount(view)).toBe(1); // gen 1: c

        const scrubber = document.querySelector<HTMLInputElement>(".compare-filmstrip-scrubber");
        if (!scrubber) {
            throw new Error("missing scrubber");
        }
        // The run so far can be scrubbed; stepping on extends it.
        expect(scrubber.max).toBe("1");
        transportButton("Step forward one generation").click();
        expect(scrubber.max).toBe("2");
        scrubber.value = "1";
        scrubber.dispatchEvent(new Event("input"));
        expect(counterText()).toBe("gen 1");

        transportButton("Back to the seed").click();
        expect(counterText()).toBe("gen 0");
        expect(liveCount(view)).toBe(2);
    });

    it("draws each board's population over the run so far, marking the generation shown", async () => {
        const { view } = mountView();
        await view.load(filmstrip([tiling("square", [{ a: 1, b: 1 }, { c: 1 }, { d: 1 }])], 3));
        const line = boardFor(view, "square").querySelector<SVGSVGElement>(
            ".compare-filmstrip-population",
        );
        expect(line?.style.visibility).toBe("hidden"); // nothing played yet

        transportButton("Step forward one generation").click();
        transportButton("Step forward one generation").click();
        expect(line?.style.visibility).toBe("");
        expect(line?.querySelector("polyline")?.getAttribute("points")).toBe(
            "0.0,0.0 24.0,7.0 48.0,7.0",
        );
        expect(line?.querySelector("circle")?.getAttribute("cx")).toBe("48.0");

        transportButton("Step back one generation").click();
        expect(line?.querySelector("circle")?.getAttribute("cx")).toBe("24.0");
    });

    it("shows the caption as a board's only control until it is painted", async () => {
        const { view } = mountView();
        await view.load(filmstrip([tiling("square", [{ a: 1, b: 1 }, { c: 1 }])], 2));

        const board = boardFor(view, "square");
        const chrome = board.querySelector(".compare-filmstrip-board-chrome");
        expect(chrome).not.toBeNull();
        expect(chrome?.querySelector(".compare-filmstrip-label")?.textContent).toBe("square");
        expect(board.querySelector(".compare-filmstrip-count")?.textContent).toBe("2 live");
        // Selection-scoped actions live in the persistent toolbelt, not tiles.
        expect(view.element.querySelector(".compare-filmstrip-open")).toBeNull();
        expect([...board.querySelectorAll("button:not([hidden] *)")]).toEqual([chrome]);
    });

    it("re-times the running clock when the speed changes", async () => {
        const { view, clock } = mountView();
        await view.load(filmstrip([tiling("square", [{ a: 1 }, { b: 1 }, { c: 1 }])], 3));

        transportButton("Play / pause").click();
        expect(clock.active()).toBe(1);
        const speed = document.querySelector<HTMLSelectElement>(".compare-filmstrip-speed");
        if (!speed) {
            throw new Error("missing speed select");
        }
        speed.value = "2";
        speed.dispatchEvent(new Event("change"));
        expect(clock.active()).toBe(1); // exactly one interval, re-timed
    });

    it("shows a fallback when a board's geometry fails to load", async () => {
        const { view } = mountView({
            previewTopology: async () => {
                throw new Error("preview boom");
            },
        });
        await view.load(filmstrip([tiling("square", [{ a: 1 }, { b: 1 }])], 2));

        expect(view.element.querySelector(".compare-filmstrip-slot")?.textContent).toBe(
            "unavailable",
        );
    });

    it("stops the clock and detaches on dispose", async () => {
        const { view, clock } = mountView();
        await view.load(filmstrip([tiling("square", [{ a: 1 }, { b: 1 }, { c: 1 }])], 3));

        transportButton("Play / pause").click();
        expect(clock.active()).toBe(1);
        view.dispose();
        expect(clock.active()).toBe(0);
        expect(document.body.contains(view.element)).toBe(false);
    });

    it("returns to the seed when another filmstrip is loaded", async () => {
        const { view } = mountView();
        await view.load(twoBoardFilmstrip());
        transportButton("Step forward one generation").click();
        expect(counterText()).toBe("gen 1");

        await view.load(filmstrip([tiling("square", [{ a: 1, b: 1 }])], 1));
        expect(view.element.querySelectorAll(".compare-filmstrip-board")).toHaveLength(1);
        expect(counterText()).toBe("gen 0");
    });

    it("preserves matching board DOM and previews when requested", async () => {
        const previewTopology = vi.fn(async () => squarePreview());
        const { view } = mountView({ previewTopology });
        await view.load(twoBoardFilmstrip());
        const squareBoard = boardFor(view, "square");
        const hexBoard = boardFor(view, "hex");
        expect(previewTopology).toHaveBeenCalledTimes(2);

        await view.load(
            filmstrip([tiling("square", [{ b: 1 }]), tiling("hex", [{ c: 1, d: 1 }])], 1),
            { preserveBoards: true },
        );

        expect(boardFor(view, "square")).toBe(squareBoard);
        expect(boardFor(view, "hex")).toBe(hexBoard);
        expect(previewTopology).toHaveBeenCalledTimes(2);
        expect(
            boardFor(view, "square").querySelector(".compare-filmstrip-count")?.textContent,
        ).toBe("1 live");
        expect(boardFor(view, "hex").querySelector(".compare-filmstrip-count")?.textContent).toBe(
            "2 live",
        );
    });

    it("enlarges a board from its caption into speaker view and returns to the gallery", async () => {
        const focusEvents: Array<string | null> = [];
        const { view } = mountView({ onFocusChange: (geometry) => focusEvents.push(geometry) });
        await view.load(twoBoardFilmstrip());

        expect(view.element.classList.contains("compare-filmstrip--speaker")).toBe(false);
        expect(view.element.querySelector(".compare-filmstrip-focus")).toBeNull();
        expect(
            boardFor(view, "square").querySelector<HTMLElement>(".compare-filmstrip-expand")
                ?.hidden,
        ).toBe(false);

        captionFor(view, "square").click();

        expect(view.element.classList.contains("compare-filmstrip--speaker")).toBe(true);
        expect(boardFor(view, "square").classList.contains("is-hero")).toBe(true);
        expect(boardFor(view, "hex").classList.contains("is-strip")).toBe(true);
        expect(
            boardFor(view, "square").querySelector<HTMLElement>(".compare-filmstrip-expand")
                ?.hidden,
        ).toBe(true);
        expect(
            boardFor(view, "hex").querySelector<HTMLElement>(".compare-filmstrip-expand")?.hidden,
        ).toBe(false);
        expect(captionFor(view, "square").getAttribute("aria-label")).toBe(
            "square: back to the wall",
        );
        expect(focusEvents).toEqual(["square"]);

        // Clicking the hero exits speaker view.
        captionFor(view, "square").click();
        expect(view.element.classList.contains("compare-filmstrip--speaker")).toBe(false);
        expect(
            boardFor(view, "square").querySelector<HTMLElement>(".compare-filmstrip-expand")
                ?.hidden,
        ).toBe(false);
        expect(focusEvents).toEqual(["square", null]);
    });

    it("keeps one toolbelt mounted while moving between Inspector and speaker view", async () => {
        const { view } = mountView();
        await view.load(twoBoardFilmstrip());
        const inspector = document.createElement("div");
        const toolbelt = document.createElement("div");
        toolbelt.className = "compare-hero-toolbelt";
        inspector.append(toolbelt);
        document.body.append(inspector);
        view.setHeroToolbelt(toolbelt);

        expect(inspector.contains(toolbelt)).toBe(true);
        expect(toolbelt.isConnected).toBe(true);

        view.focus("square");
        const heroTools = view.element.querySelector<HTMLElement>(".compare-hero-tools");
        expect(heroTools?.hidden).toBe(false);
        expect(heroTools?.contains(toolbelt)).toBe(true);

        // Enlarging another board leaves it where it is, with its focus.
        const action = document.createElement("button");
        toolbelt.append(action);
        action.focus();
        view.setSelectedBoard("hex");
        view.focus("hex");
        expect(heroTools?.contains(toolbelt)).toBe(true);
        expect(document.activeElement).toBe(action);

        // Back to the gallery returns the same node to its stable Inspector home.
        view.focus(null);
        expect(heroTools?.hidden).toBe(true);
        expect(inspector.contains(toolbelt)).toBe(true);
        expect(toolbelt.isConnected).toBe(true);

        // A full wall replacement also returns the node before old boards leave.
        view.focus("square");
        await view.load(twoBoardFilmstrip());
        expect(inspector.contains(toolbelt)).toBe(true);
        expect(toolbelt.isConnected).toBe(true);
    });

    it("swaps focus when a strip board's caption is clicked in speaker view", async () => {
        const { view } = mountView();
        await view.load(twoBoardFilmstrip());
        view.focus("square");
        expect(boardFor(view, "square").classList.contains("is-hero")).toBe(true);

        captionFor(view, "hex").click();
        expect(boardFor(view, "hex").classList.contains("is-hero")).toBe(true);
        expect(boardFor(view, "square").classList.contains("is-strip")).toBe(true);
    });

    it("ignores a focus request for an unknown geometry", async () => {
        const focusEvents: Array<string | null> = [];
        const { view } = mountView({ onFocusChange: (geometry) => focusEvents.push(geometry) });
        await view.load(twoBoardFilmstrip());

        view.focus("not-a-tiling");
        expect(view.element.classList.contains("compare-filmstrip--speaker")).toBe(false);
        expect(focusEvents).toEqual([]);
    });

    /** Press the first cell, pass over the others, and let go on the last. */
    function drag(view: FilmstripViewController, geometry: string, cells: string[]): void {
        const slot = boardFor(view, geometry).querySelector(".compare-filmstrip-slot")!;
        const cell = (id: string): Element => slot.querySelector(`[data-cell-id="${id}"]`)!;
        const pointer = (type: string): MouseEvent =>
            new MouseEvent(type, { bubbles: true, button: 0 });
        slot.setPointerCapture = () => {};
        cell(cells[0]!).dispatchEvent(pointer("pointerdown"));
        for (const id of cells.slice(1)) {
            document.elementFromPoint = () => cell(id);
            slot.dispatchEvent(pointer("pointermove"));
        }
        slot.dispatchEvent(pointer("pointerup"));
    }

    function liveCells(view: FilmstripViewController, geometry: string): string[] {
        return Object.keys(view.cellsAt(geometry, view.currentFrameIndex()));
    }

    function paintTool(view: FilmstripViewController, label: string): HTMLButtonElement {
        return view.element.querySelector<HTMLButtonElement>(
            `.compare-paint-tool[aria-label="${label}"]`,
        )!;
    }

    it("paints one board from the gallery and leaves the others alone", async () => {
        const onPaintingChange = vi.fn();
        const { view } = mountView({ onPaintingChange });
        await view.load(twoBoardFilmstrip());

        drag(view, "square", ["b", "c"]);

        expect(liveCells(view, "square")).toEqual(["a", "b", "c"]);
        expect(liveCells(view, "hex")).toEqual(["a"]);
        expect(onPaintingChange).toHaveBeenCalledExactlyOnceWith("square", false);
        expect(boardFor(view, "square").classList.contains("is-painted")).toBe(true);
        expect(boardFor(view, "hex").classList.contains("is-painted")).toBe(false);
        expect(view.element.classList.contains("compare-filmstrip--speaker")).toBe(false);

        // Pressing a live cell in the gallery turns it off.
        drag(view, "square", ["a"]);
        expect(liveCells(view, "square")).toEqual(["b", "c"]);
    });

    it("keeps running while a board is on its own, settled or not", async () => {
        const { view, clock } = mountView();
        await view.load(twoBoardFilmstrip());
        drag(view, "square", ["b"]);
        transportButton("Play / pause").click();
        const ticks = SETTLED_TICKS * 3;
        for (let tick = 0; tick < ticks; tick += 1) {
            clock.tick();
        }
        expect(view.currentFrameIndex()).toBe(ticks);

        boardFor(view, "square")
            .querySelector<HTMLButtonElement>('[aria-label^="Rejoin"]')!
            .click();
        expect(view.paintings().size).toBe(0);
        expect(view.currentFrameIndex()).toBe(ticks);
        for (let tick = 0; tick < SETTLED_TICKS; tick += 1) {
            clock.tick();
        }
        expect(view.currentFrameIndex()).toBe(0);
    });

    it("holds the clock while drawing, and lets go when the board leaves", async () => {
        const { view, clock } = mountView();
        await view.load(twoBoardFilmstrip());
        transportButton("Play / pause").click();
        const slot = boardFor(view, "square").querySelector(".compare-filmstrip-slot")!;
        slot.setPointerCapture = () => {};
        slot.querySelector('[data-cell-id="d"]')!.dispatchEvent(
            new MouseEvent("pointerdown", { bubbles: true, button: 0 }),
        );
        clock.tick();
        expect(view.currentFrameIndex()).toBe(0);

        view.removeBoard("square");
        clock.tick();
        expect(view.currentFrameIndex()).toBe(1);
    });

    it("drops a stroke the browser cancels", async () => {
        const onPaintingChange = vi.fn();
        const { view } = mountView({ onPaintingChange });
        await view.load(twoBoardFilmstrip());
        const slot = boardFor(view, "square").querySelector(".compare-filmstrip-slot")!;
        slot.setPointerCapture = () => {};
        const cell = slot.querySelector('[data-cell-id="d"]')!;

        cell.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
        expect(liveCells(view, "square")).toEqual(["a", "d"]);
        cell.dispatchEvent(new MouseEvent("pointercancel", { bubbles: true }));

        expect(liveCells(view, "square")).toEqual(["a"]);
        expect(onPaintingChange).not.toHaveBeenCalled();
    });

    it("drops what the first finger drew when a second one lands on the enlarged board", async () => {
        const onPaintingChange = vi.fn();
        const { view, clock } = mountView({ onPaintingChange });
        await view.load(twoBoardFilmstrip());
        view.focus("square");
        transportButton("Play / pause").click();
        const slot = boardFor(view, "square").querySelector(".compare-filmstrip-slot")!;
        slot.setPointerCapture = () => {};
        const touch = (type: string, id: number, cell: string): void => {
            const target = slot.querySelector(`[data-cell-id="${cell}"]`)!;
            document.elementFromPoint = () => target;
            target.dispatchEvent(
                new PointerEvent(type, {
                    bubbles: true,
                    pointerId: id,
                    pointerType: "touch",
                    isPrimary: id === 1,
                }),
            );
        };

        touch("pointerdown", 1, "d");
        expect(liveCells(view, "square")).toEqual(["a", "d"]);
        touch("pointerdown", 2, "b");
        expect(liveCells(view, "square")).toEqual(["a"]);
        // The finger that stays down does not draw either, and the clock is free again.
        touch("pointermove", 1, "c");
        touch("pointerup", 2, "b");
        touch("pointermove", 1, "b");
        touch("pointerup", 1, "b");
        expect(liveCells(view, "square")).toEqual(["a"]);
        expect(onPaintingChange).not.toHaveBeenCalled();
        clock.tick();
        expect(view.currentFrameIndex()).toBe(1);
    });

    it("sets a disk apart and says that its tiling goes on", async () => {
        const previewTopology = vi.fn(async () => ({ ...squarePreview(), disk: true as const }));
        const { view } = mountView({ previewTopology });
        await view.load(twoBoardFilmstrip());
        const slot = view.element.querySelector(".compare-filmstrip-slot.is-disk");
        expect(slot?.querySelector(".compare-filmstrip-rim-note")?.textContent).toContain(
            "stops at the rim",
        );
    });

    it("offers the tools on the enlarged board and uses them there", async () => {
        const { view } = mountView();
        await view.load(twoBoardFilmstrip());
        expect(view.element.querySelector(".compare-paint-tools")).toBeNull();

        view.focus("square");
        expect(view.element.querySelector(".compare-paint-tools")).not.toBeNull();

        // The pen draws, so pressing a live cell leaves it live.
        paintTool(view, "Brush size 2").click();
        drag(view, "square", ["a"]);
        expect(liveCells(view, "square")).toEqual(["a", "b", "c"]);

        paintTool(view, "Erase cells").click();
        paintTool(view, "Brush size 1").click();
        drag(view, "square", ["a"]);
        expect(liveCells(view, "square")).toEqual(["b", "c"]);

        paintTool(view, "Undo the last painting change").click();
        expect(liveCells(view, "square")).toEqual(["a", "b", "c"]);
        paintTool(view, "Redo the last painting change").click();
        paintTool(view, "Clear this board").click();
        expect(liveCells(view, "square")).toEqual([]);
    });

    it("draws every copy of a cell with the kaleidoscope, where the tiling repeats", async () => {
        const { view } = mountView({ previewTopology: repeatingSquare });
        await view.load(twoBoardFilmstrip());
        const button = paintTool.bind(null, view, "Draw on every copy of a cell at once");

        view.focus("hex");
        expect(button().disabled).toBe(true);
        expect(button().title).toContain("tilings that repeat");
        expect(view.handleToolKey(new KeyboardEvent("keydown", { key: "k" }))).toBe(true);
        expect(button().getAttribute("aria-pressed")).toBe("false");

        view.focus("square");
        expect(button().disabled).toBe(false);
        view.handleToolKey(new KeyboardEvent("keydown", { key: "m" }));
        view.handleToolKey(new KeyboardEvent("keydown", { key: "k" }));
        expect(button().getAttribute("aria-pressed")).toBe("true");
        // Moving draws nothing, so the pen takes over.
        expect(paintTool(view, "Draw cells").getAttribute("aria-pressed")).toBe("true");
        drag(view, "square", ["1:3"]);
        expect(liveCells(view, "square")).toEqual(["1:3", "1:11"]);
        expect(view.runAt("square", 0)).toBe("kaleidoscope");
    });

    describe("without an edge", () => {
        const ENDLESS = "Go on past the edge of the board";
        const KALEIDOSCOPE = "Draw on every copy of a cell at once";

        beforeEach(() => {
            vi.stubGlobal(
                "Path2D",
                class {
                    moveTo(): void {}
                    lineTo(): void {}
                    closePath(): void {}
                },
            );
        });
        afterEach(() => vi.unstubAllGlobals());

        async function openEndless(): Promise<Harness> {
            const harness = mountView({ previewTopology: repeatingSquare });
            const { view } = harness;
            await view.load(twoBoardFilmstrip());
            view.focus("square");
            paintTool(view, KALEIDOSCOPE).click();
            drag(view, "square", ["1:3"]);
            paintTool(view, ENDLESS).click();
            return harness;
        }

        const isEndless = (view: FilmstripViewController): boolean =>
            view.element.classList.contains("compare-filmstrip--endless") &&
            boardFor(view, "square").querySelector(".compare-endless") !== null;

        const press = (view: FilmstripViewController, key: string): boolean =>
            view.handleToolKey(new KeyboardEvent("keydown", { key }));
        const isPressed = (view: FilmstripViewController, label: string): boolean =>
            paintTool(view, label).getAttribute("aria-pressed") === "true";
        const count = (view: FilmstripViewController): string =>
            boardFor(view, "square").querySelector(".compare-filmstrip-count")!.textContent;

        it("keeps a drawing single, as one change, and lets it leave the board", async () => {
            const { view } = mountView({ previewTopology: gliderSquare });
            await view.load(twoBoardFilmstrip());
            view.focus("square");
            const glider = { "14:13": 1, "15:14": 1, "13:15": 1, "14:15": 1, "15:15": 1 };
            view.drawBoard("square", 0, glider);
            press(view, "n");
            expect(isEndless(view)).toBe(true);
            expect(view.cellsAt("square", 0)).toEqual(glider);
            expect(view.runAt("square", 0)).toBe("endless");
            view.seek(40);
            expect(liveCells(view, "square").sort()).toEqual(
                ["24:23", "25:24", "23:25", "24:25", "25:25"].sort(),
            );

            // The board on its own shows none of them, but they are still there.
            press(view, "n");
            expect(isEndless(view)).toBe(false);
            expect(liveCells(view, "square")).toHaveLength(5);

            view.undoPainting();
            press(view, "n");
            view.undoPainting();
            expect(isEndless(view)).toBe(false);
            expect(view.cellsAt("square", 0)).toEqual(glider);
            expect(view.runAt("square", 0)).toBe("board");
        });

        it("repeats the middle of the view with the kaleidoscope, and goes back to one", async () => {
            const { view } = mountView({ previewTopology: repeatingSquare });
            await view.load(twoBoardFilmstrip());
            view.focus("hex");
            expect(paintTool(view, ENDLESS).disabled).toBe(true);
            view.focus("square");
            // The view's middle is at row 8, so row 7 is nearer to it than row 15.
            view.drawBoard("square", 0, { "0:7": 1, "1:15": 1 });
            press(view, "n");
            press(view, "k");
            expect(isEndless(view)).toBe(true);
            expect(liveCells(view, "square")).toEqual(["0:7", "0:15"]);
            expect(count(view)).toBe("1 live in each copy");
            expect(paintTool(view, "Go to the pattern").disabled).toBe(true);

            press(view, "k");
            expect(isEndless(view)).toBe(true);
            expect(liveCells(view, "square")).toEqual(["0:7"]);
            expect(count(view)).toBe("1 live");
            // The tool follows the drawing back through each change.
            view.undoPainting();
            expect(isPressed(view, KALEIDOSCOPE)).toBe(true);
            view.undoPainting();
            expect(isPressed(view, KALEIDOSCOPE)).toBe(false);
            expect(liveCells(view, "square")).toEqual(["0:7", "1:15"]);

            // With nothing in the middle, what is elsewhere is copied.
            view.drawBoard("square", 0, { "1:15": 1 }, "endless");
            press(view, "k");
            expect(liveCells(view, "square")).toEqual(["1:7", "1:15"]);
        });

        it("goes on past the edge of a tiling that never repeats, without copies", async () => {
            const { view } = mountView({
                previewTopology: async (request) =>
                    request.geometry === "hex"
                        ? repeatingSquare({ geometry: "square" })
                        : { ...(await squarePreview()), ...tiledPreview() },
            });
            await view.load(twoBoardFilmstrip());
            view.focus("hex");
            press(view, "k");
            view.focus("square");
            expect(paintTool(view, KALEIDOSCOPE).disabled).toBe(true);
            expect(paintTool(view, ENDLESS).disabled).toBe(false);
            const { plane } = tiledSetup();
            const start = plane.tiles.at(0, 0);
            const far = plane.tiles.at(300, -200);
            const cells = { [plane.idOf(start)]: 1, [plane.idOf(far)]: 1 };
            view.drawBoard("square", 0, cells, "endless");
            press(view, "n");
            expect(isEndless(view)).toBe(true);
            expect(view.runAt("square", 0)).toBe("endless");
            expect(isPressed(view, KALEIDOSCOPE)).toBe(false);
            expect(view.cellsAt("square", 0)).toEqual(cells);
            expect(count(view)).toBe("2 live");
            press(view, "k");
            expect(isPressed(view, KALEIDOSCOPE)).toBe(false);
            expect(view.cellsAt("square", 0)).toEqual(cells);

            press(view, "n");
            expect(isEndless(view)).toBe(false);
            expect(paintTool(view, KALEIDOSCOPE).disabled).toBe(true);
        });

        it("opens a blank board ready to draw, and stays open for it", async () => {
            const { view } = mountView({ previewTopology: repeatingSquare });
            await view.load(twoBoardFilmstrip());
            view.focus("square");
            view.drawBoard("square", 0, { "0:0": 1 });
            view.drawBoard("square", 0, {});
            press(view, "n");
            expect(isEndless(view)).toBe(true);
            expect(isPressed(view, "Draw cells")).toBe(true);
            expect(isPressed(view, KALEIDOSCOPE)).toBe(false);
            view.drawBoard("square", 0, { "0:-3": 1 }, "endless");
            expect(isEndless(view)).toBe(true);
            expect(liveCells(view, "square")).toEqual(["0:-3"]);
            // An earlier generation leads up to this drawing, so it can be shown too.
            view.seek(4);
            view.drawBoard("square", 4, { "0:-9": 1 }, "endless");
            view.seek(2);
            expect(isEndless(view)).toBe(true);
        });

        it("runs only that board, and the others catch up when it closes", async () => {
            const { view } = await openEndless();
            expect(isEndless(view)).toBe(true);
            expect(paintTool(view, "Move the view").getAttribute("aria-pressed")).toBe("true");
            const hex = boardFor(view, "hex");
            const shown = hex.innerHTML;
            view.seek(1);
            expect(hex.innerHTML).toBe(shown);

            paintTool(view, ENDLESS).click();
            expect(isEndless(view)).toBe(false);
            expect(hex.querySelector("polygon.is-live")?.getAttribute("data-cell-id")).toBe("c");
            expect(boardFor(view, "square").querySelector("svg.compare-thumb")).not.toBeNull();
        });

        it("closes when its cells run on the board again", async () => {
            const { view } = await openEndless();
            press(view, "k");
            press(view, "n");
            press(view, "n");
            expect(isEndless(view)).toBe(true);
            view.drawBoard("square", 0, { "1:3": 1 });
            expect(isEndless(view)).toBe(false);
            expect(liveCells(view, "square")).toEqual(["1:3"]);

            paintTool(view, ENDLESS).click();
            expect(isEndless(view)).toBe(true);
            view.focus("hex");
            expect(isEndless(view)).toBe(false);
        });

        it("stays open when another run brings the drawing back", async () => {
            const { view } = await openEndless();
            await view.load(twoBoardFilmstrip(), {
                preserveBoards: true,
                drawings: new Map([
                    [
                        "square",
                        [{ generation: 0, cells: { "1:3": 1, "1:11": 1 }, kaleidoscope: true }],
                    ],
                ]),
            });
            expect(isEndless(view)).toBe(true);
            await view.load(twoBoardFilmstrip(), { preserveBoards: true });
            expect(isEndless(view)).toBe(false);
        });
    });

    it("chooses a strip board instead of painting it", async () => {
        const { view } = mountView();
        await view.load(twoBoardFilmstrip());
        view.focus("square");

        drag(view, "hex", ["b"]);
        boardFor(view, "hex").querySelector<HTMLElement>(".compare-filmstrip-slot")!.click();

        expect(view.paintings().size).toBe(0);
        expect(boardFor(view, "hex").classList.contains("is-hero")).toBe(true);
    });

    it("hands a painted board over to the rest of the wall", async () => {
        const onApplyToAll = vi.fn();
        const { view } = mountView({ onApplyToAll });
        await view.load(twoBoardFilmstrip());
        const apply = boardFor(view, "hex").querySelector<HTMLButtonElement>(
            '[aria-label^="Apply to all"]',
        )!;
        expect(apply.closest<HTMLElement>(".compare-painted-chip")!.hidden).toBe(true);

        drag(view, "hex", ["b"]);
        expect(apply.closest<HTMLElement>(".compare-painted-chip")!.hidden).toBe(false);
        apply.click();

        expect(onApplyToAll).toHaveBeenCalledExactlyOnceWith("hex");
    });
});
