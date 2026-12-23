/**
 * The atlas: every tiling running the wall's rule and seed at once, sorted by
 * what becomes of the pattern. It is the wall seen from further away: a card is
 * the board the wall would show, and choosing one puts it there.
 */

import type { SimulationBackend } from "../types/backend.js";
import {
    ATLAS_GENERATIONS,
    runAtlasBoard,
    type AtlasBoard,
    type AtlasFate,
} from "./atlas-board.js";
import { element as el } from "./compare-dom.js";
import type { CompareRunConfig } from "./compare-run-link.js";
import type { CompareTilingOption } from "./compare-tiling-options.js";
import { FilmstripPlayer } from "./filmstrip-player.js";

/** Canvas pixels to a side; cards are at most about half this wide. */
const CARD_PIXELS = 300;
/** Downloads under way at once. */
const PARALLEL_LOADS = 4;
/** How long to wait for more edits before running everything again. */
const RERUN_DELAY_MS = 250;
/** A generation where most rules show something, for when nothing moves by itself. */
const STILL_GENERATION = 8;

type FateKind = AtlasFate["kind"];

const GROUPS: readonly { kind: FateKind; title: string; about: string }[] = [
    {
        kind: "changing",
        title: "Keeps changing",
        about: `Still doing something new at generation ${ATLAS_GENERATIONS}.`,
    },
    {
        kind: "left",
        title: "Leaves the view",
        about: "The pattern lives on, but travels out of sight. Slowest first.",
    },
    {
        kind: "settled",
        title: "Settles",
        about: "It freezes, or repeats itself. The last to settle come first.",
    },
    { kind: "extinct", title: "Dies out", about: "Nothing is left. The longest lived come first." },
];

export function describeFate(fate: AtlasFate): string {
    switch (fate.kind) {
        case "changing":
            return `Still changing at ${ATLAS_GENERATIONS}`;
        case "left":
            return `Out of view at ${fate.generation}`;
        case "settled":
            return fate.period === 1
                ? `Frozen from ${fate.generation}`
                : `Repeats every ${fate.period} from ${fate.generation}`;
        case "extinct":
            return `Gone at ${fate.generation}`;
    }
}

const EDGE_NOTE =
    "The pattern reached the edge of this board first, so a larger board could end differently.";

export interface CompareAtlasOptions {
    backend: SimulationBackend;
    tilings: readonly CompareTilingOption[];
    /** The run to show; null while its settings are incomplete. */
    getConfig(): CompareRunConfig | null;
    /** The run in words, such as "Conway from the acorn seed". */
    describeRun(config: CompareRunConfig): string;
    getLiveColor(): (state: number) => string;
    isCompatible(tiling: CompareTilingOption): boolean;
    isOnWall(geometry: string): boolean;
    /** Why the wall cannot change at all now; null when it can. */
    whyLocked(): string | null;
    /** Why the wall has no room for a tiling; null when it has. */
    whyDoesNotFit(geometry: string): string | null;
    /** The wall's limits, shown when no other tiling fits. */
    wallLimit(): string;
    /** Put a tiling on the wall, or take it off. */
    onToggle(geometry: string): void;
    /** Back to the wall; `compare` when the user asked to see their choice run. */
    onClose(compare: boolean): void;
    prefersStill(): boolean;
    /** Show a run on the shared playback controls. */
    onPlayer(player: FilmstripPlayer): void;
}

export interface CompareAtlas {
    element: HTMLElement;
    isOpen(): boolean;
    open(): void;
    /** Returns false when it was not open. */
    close(): boolean;
    /** The run, or which tilings are on the wall, may have changed. */
    refresh(): void;
    dispose(): void;
}

interface Card {
    tiling: CompareTilingOption;
    button: HTMLButtonElement;
    canvas: HTMLCanvasElement;
    fate: HTMLElement;
    board: AtlasBoard | null;
    /** The empty board, drawn once. */
    empty: HTMLCanvasElement | null;
    paths: readonly Path2D[];
    shown: number;
}

interface Group {
    kind: FateKind | null;
    section: HTMLElement;
    count: HTMLElement;
    grid: HTMLElement;
}

function createGroup(kind: FateKind | null, title: string, about: string): Group {
    const count = el("span", { class: "compare-atlas-count" });
    const grid = el("div", { class: "compare-atlas-grid" });
    const section = el("section", { class: "compare-atlas-group", "aria-label": title }, [
        el("div", { class: "compare-atlas-group-heading" }, [
            el("h3", {}, [el("span", { textContent: title }), count]),
            el("p", { textContent: about }),
        ]),
        grid,
    ]);
    return { kind, section, count, grid };
}

/** Longest first; a tie keeps the catalog's order. */
function lifetime(fate: AtlasFate): number {
    return fate.kind === "changing" ? ATLAS_GENERATIONS : fate.generation;
}

function runKey({ geometries: _, ...run }: CompareRunConfig): string {
    return JSON.stringify(run);
}

function pathOf(vertices: readonly { x: number; y: number }[]): Path2D {
    const path = new Path2D();
    vertices.forEach(({ x, y }, index) => (index === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
    path.closePath();
    return path;
}

export function createCompareAtlas(options: CompareAtlasOptions): CompareAtlas {
    const heading = el("h2", { textContent: "All tilings", tabindex: "-1" });
    const summary = el("p", { class: "compare-atlas-summary" });
    const progress = el("span", { class: "compare-atlas-progress" });
    const search = el("input", {
        class: "compare-field compare-atlas-search",
        type: "search",
        placeholder: "Search tilings",
        "aria-label": "Search all tilings",
    });
    const pending = createGroup(null, "Running", "Each tiling runs on the board the wall uses.");
    const groups = [...GROUPS.map(({ kind, title, about }) => createGroup(kind, title, about))];
    const nothing = el("p", {
        class: "compare-atlas-nothing",
        textContent: "No tilings match this search.",
        hidden: true,
    });
    const edgeNote = el("p", {
        class: "compare-atlas-nothing",
        textContent: `* ${EDGE_NOTE}`,
        hidden: true,
    });
    const chosen = el("div", { class: "compare-atlas-chosen", "aria-label": "On the wall" });
    const done = el("button", {
        class: "compare-run compare-atlas-done",
        type: "button",
        textContent: "Compare these",
    });
    const scroller = el("div", { class: "compare-atlas-scroll" }, [
        el("div", { class: "compare-atlas-heading" }, [
            el("div", {}, [heading, summary]),
            progress,
            search,
        ]),
        ...groups.map(({ section }) => section),
        pending.section,
        nothing,
        edgeNote,
    ]);
    const root = el(
        "section",
        { class: "compare-atlas", hidden: true, "aria-label": "All tilings" },
        [scroller, el("div", { class: "compare-atlas-tray" }, [chosen, done])],
    );

    let cards = new Map<string, Card>();
    let player: FilmstripPlayer | null = null;
    let unsubscribe: (() => void) | null = null;
    let controller: AbortController | null = null;
    let key = "";
    let failed = 0;
    let rerun = 0;
    /** What the tray lists, so that it is only redrawn when that changes. */
    let listed = "";

    const isOpen = (): boolean => !root.hidden;

    /** CSS colors, custom properties included, as the canvas takes them. */
    function resolver(): (color: string) => string {
        const probe = el("span", { hidden: true });
        root.append(probe);
        const known = new Map<string, string>();
        const resolve = (color: string): string => {
            let resolved = known.get(color);
            if (resolved === undefined) {
                probe.style.color = color;
                resolved = getComputedStyle(probe).color || color;
                known.set(color, resolved);
            }
            return resolved;
        };
        return resolve;
    }
    let resolveColor: (color: string) => string = (color) => color;

    function prepare(card: Card): void {
        const { board } = card;
        const empty = document.createElement("canvas");
        empty.width = CARD_PIXELS;
        empty.height = CARD_PIXELS;
        const context = board && empty.getContext("2d");
        if (!board || !context) {
            return;
        }
        const { frame } = board;
        const scale = CARD_PIXELS / frame.width;
        context.setTransform(scale, 0, 0, scale, -frame.x * scale, -frame.y * scale);
        context.lineWidth = 0.8 / scale;
        context.strokeStyle = "rgba(31, 36, 48, 0.16)";
        card.paths = board.cells.map(({ vertices }) => pathOf(vertices));
        board.cells.forEach(({ fill }, index) => {
            const path = card.paths[index];
            if (path) {
                context.fillStyle = resolveColor(fill);
                context.fill(path);
                context.stroke(path);
            }
        });
        card.empty = empty;
    }

    function draw(card: Card, generation: number): void {
        const { board, empty, canvas } = card;
        const context = board && empty && canvas.getContext("2d");
        if (!context || card.shown === generation) {
            return;
        }
        card.shown = generation;
        const { frame } = board;
        const scale = CARD_PIXELS / frame.width;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.drawImage(empty, 0, 0);
        context.setTransform(scale, 0, 0, scale, -frame.x * scale, -frame.y * scale);
        const colorOf = options.getLiveColor();
        board.statesAt(generation).forEach((state, index) => {
            const path = state === 0 ? undefined : card.paths[index];
            if (path) {
                context.fillStyle = resolveColor(colorOf(state));
                context.fill(path);
            }
        });
    }

    function drawAll(): void {
        for (const card of cards.values()) {
            draw(card, player?.index ?? 0);
        }
    }

    function createCard(tiling: CompareTilingOption): Card {
        const canvas = el("canvas", {
            width: String(CARD_PIXELS),
            height: String(CARD_PIXELS),
            "aria-hidden": "true",
        });
        const fate = el("span", { class: "compare-atlas-fate", textContent: "…" });
        const button = el("button", { class: "compare-atlas-card", type: "button" }, [
            canvas,
            el("span", { class: "compare-atlas-name", textContent: tiling.label }),
            fate,
        ]);
        button.dataset.geometry = tiling.geometry;
        button.addEventListener("click", () => {
            if (button.getAttribute("aria-disabled") !== "true") {
                options.onToggle(tiling.geometry);
                refreshChoices();
            }
        });
        return { tiling, button, canvas, fate, board: null, empty: null, paths: [], shown: -1 };
    }

    function matches({ tiling }: Card): boolean {
        const query = search.value.trim().toLowerCase();
        return [tiling.label, tiling.geometry, tiling.family, tiling.group].some((value) =>
            value.toLowerCase().includes(query),
        );
    }

    /** Put each card in the group its fate belongs to. */
    function arrange(): void {
        const visible = [...cards.values()].filter(matches);
        for (const { kind, section, count, grid } of [...groups, pending]) {
            const members = visible
                .filter(({ board }) => (board?.fate.kind ?? null) === kind)
                .sort((left, right) =>
                    left.board && right.board
                        ? lifetime(right.board.fate) - lifetime(left.board.fate)
                        : 0,
                );
            section.hidden = members.length === 0;
            count.textContent = String(members.length);
            const buttons = members.map(({ button }) => button);
            // Moving a card drops its focus, so leave a group that has not changed.
            if (
                buttons.length !== grid.children.length ||
                buttons.some((button, index) => grid.children[index] !== button)
            ) {
                const focused = document.activeElement;
                grid.replaceChildren(...buttons);
                if (focused instanceof HTMLElement && grid.contains(focused)) {
                    focused.focus({ preventScroll: true });
                }
            }
        }
        nothing.hidden = visible.length > 0;
        edgeNote.hidden = !visible.some(({ board }) => board?.metEdge);
    }

    /** Mark the cards on the wall, and list them in the tray. */
    function refreshChoices(): void {
        const locked = options.whyLocked();
        const onWall = options.tilings.filter(({ geometry }) => options.isOnWall(geometry));
        const others = [...cards.keys()].filter((geometry) => !options.isOnWall(geometry));
        const full =
            others.length > 0 && others.every((geometry) => options.whyDoesNotFit(geometry))
                ? options.wallLimit()
                : null;
        for (const { tiling, button } of cards.values()) {
            const isChosen = options.isOnWall(tiling.geometry);
            const last = onWall.length === 1 ? "The wall keeps at least one tiling" : null;
            const blocked = locked ?? (isChosen ? last : options.whyDoesNotFit(tiling.geometry));
            button.setAttribute("aria-pressed", String(isChosen));
            button.setAttribute("aria-disabled", String(blocked !== null));
            button.title =
                blocked ??
                (isChosen
                    ? `Take ${tiling.label} off the wall`
                    : `Put ${tiling.label} on the wall`);
        }
        const nowListed = [
            locked ?? "",
            full ?? "",
            ...onWall.map(({ geometry }) => geometry),
        ].join();
        if (nowListed === listed) {
            return;
        }
        listed = nowListed;
        chosen.replaceChildren(
            el("span", {
                class: "compare-atlas-chosen-label",
                textContent: full ? "On the wall · full" : "On the wall",
                title: full ?? "",
            }),
            ...onWall.map((tiling) => {
                const label = `Take ${tiling.label} off the wall`;
                const chip = el("button", {
                    class: "compare-atlas-chip",
                    type: "button",
                    title: label,
                    "aria-label": label,
                    disabled: locked !== null || onWall.length === 1,
                    textContent: `${tiling.label} ×`,
                });
                chip.addEventListener("click", () => {
                    options.onToggle(tiling.geometry);
                    refreshChoices();
                    // The chip is gone; stay in the tray.
                    done.focus();
                });
                return chip;
            }),
        );
    }

    function showProgress(): void {
        const finished = [...cards.values()].filter(({ board }) => board).length;
        scroller.setAttribute("aria-busy", String(finished + failed < cards.size));
        progress.textContent =
            finished + failed < cards.size
                ? `${finished} of ${cards.size}`
                : failed > 0
                  ? `${failed} could not be loaded`
                  : "";
    }

    async function runCard(card: Card, config: CompareRunConfig, signal: AbortSignal) {
        const { geometry } = card.tiling;
        const { board_sizes: _, ...run } = config;
        const result = await options.backend.requestFilmstrip(
            { ...run, geometries: [geometry], frames: 1 },
            { signal },
        );
        const spec = result.tilings[0]?.topology_spec;
        const seed = result.tilings[0]?.frames[0];
        if (!spec || !seed || signal.aborted) {
            return;
        }
        const preview = await options.backend.previewTopology({
            geometry,
            width: spec.width,
            height: spec.height,
            ...(spec.patch_depth === undefined ? {} : { patch_depth: spec.patch_depth }),
        });
        // Let the page draw and answer between boards.
        await new Promise((resolve) => setTimeout(resolve));
        if (signal.aborted) {
            return;
        }
        card.board = runAtlasBoard(preview, seed, config.rule);
        if (!card.board) {
            throw new Error("This rule does not run here.");
        }
        card.fate.textContent = describeFate(card.board.fate) + (card.board.metEdge ? " *" : "");
        card.fate.title = card.board.metEdge ? EDGE_NOTE : "";
        prepare(card);
        draw(card, player?.index ?? 0);
    }

    async function run(config: CompareRunConfig): Promise<void> {
        controller?.abort();
        controller = new AbortController();
        const { signal } = controller;
        resolveColor = resolver();
        failed = 0;
        cards = new Map(
            options.tilings
                .filter(options.isCompatible)
                .map((tiling) => [tiling.geometry, createCard(tiling)]),
        );
        summary.textContent = `${options.describeRun(config)}, run on every tiling. Choose which to compare.`;
        startPlayer();
        arrange();
        refreshChoices();
        showProgress();
        // The wall's own tilings are downloaded already, so they come first.
        const queue = [...cards.values()].sort(
            (left, right) =>
                Number(options.isOnWall(right.tiling.geometry)) -
                Number(options.isOnWall(left.tiling.geometry)),
        );
        const work = async (): Promise<void> => {
            for (let card = queue.shift(); card && !signal.aborted; card = queue.shift()) {
                try {
                    await runCard(card, config, signal);
                } catch {
                    if (!signal.aborted) {
                        failed += 1;
                        card.fate.textContent = "Could not be loaded";
                    }
                }
                if (!signal.aborted) {
                    arrange();
                    showProgress();
                }
            }
        };
        await Promise.all(Array.from({ length: PARALLEL_LOADS }, work));
    }

    /** One clock for every card, which starts over once they have all ended. */
    function startPlayer(): void {
        unsubscribe?.();
        const boards = (): AtlasBoard[] =>
            [...cards.values()].flatMap(({ board }) => (board ? [board] : []));
        const next = new FilmstripPlayer({
            isSettled: (index) =>
                index >= ATLAS_GENERATIONS ||
                boards().every(({ fate }) => fate.kind !== "changing" && index >= fate.generation),
            // Once most cards have emptied, the few slow ones do not hold up the rest.
            hasLeft: (index) => {
                const all = boards();
                const gone = all.filter(
                    ({ fate }) => fate.kind === "left" && index >= fate.generation,
                );
                return gone.length > all.length / 2;
            },
            isBlank: (index) =>
                boards().every((board) => board.statesAt(index).every((state) => state === 0)),
        });
        unsubscribe = next.subscribe(drawAll);
        player = next;
        options.onPlayer(next);
        if (options.prefersStill()) {
            next.seek(STILL_GENERATION);
        } else {
            next.play();
        }
    }

    /** Run everything again when the wall's run is another one. */
    function follow(): boolean {
        const config = options.getConfig();
        const wanted = config && runKey(config);
        if (!config || !wanted || (wanted === key && failed === 0)) {
            return false;
        }
        key = wanted;
        void run(config);
        return true;
    }

    function close(compare = false): boolean {
        if (!isOpen()) {
            return false;
        }
        window.clearTimeout(rerun);
        root.hidden = true;
        player?.pause();
        options.onClose(compare);
        return true;
    }

    search.addEventListener("input", arrange);
    done.addEventListener("click", () => close(true));

    return {
        element: root,
        isOpen,
        open(): void {
            if (isOpen()) {
                return;
            }
            root.hidden = false;
            scroller.scrollTop = 0;
            if (!follow() && player) {
                options.onPlayer(player);
                refreshChoices();
                if (!options.prefersStill()) {
                    player.play();
                }
            }
            heading.focus({ preventScroll: true });
        },
        close: () => close(),
        refresh(): void {
            if (!isOpen()) {
                return;
            }
            refreshChoices();
            const config = options.getConfig();
            if (config && runKey(config) !== key) {
                window.clearTimeout(rerun);
                rerun = window.setTimeout(follow, RERUN_DELAY_MS);
            }
        },
        dispose(): void {
            window.clearTimeout(rerun);
            controller?.abort();
            unsubscribe?.();
        },
    };
}
