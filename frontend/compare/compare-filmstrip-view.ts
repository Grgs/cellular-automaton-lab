/**
 * The live, synchronized side-by-side view. It takes a `SeedFilmstripResult`
 * (one board state per generation for each tiling, all sharing one frame count)
 * and renders every tiling in lockstep off a single {@link FilmstripPlayer}.
 *
 * The player owns the shared frame index; the {@link FilmstripTransportController}
 * (pinned below the stage) owns the clock and playback controls. This view owns
 * only the rendering: per tiling it fetches the board geometry once, then redraws
 * `frames[index]` with {@link buildBoardThumbnailSvg} whenever the index moves.
 * On `load` it hands the fresh player to the transport via `transport.attach`.
 */

import type { SimulationBackend } from "../types/backend.js";
import type {
    CellStateDefinition,
    PointPayload,
    RuleDefinition,
    SeedFilmstripResult,
    TopologyFilmstrip,
    TopologyOption,
    TopologyPreview,
    TopologySpec,
} from "../types/domain.js";
import { isSameEverywhere } from "../standalone/wall-engine.js";
import type { RepeatingPlane, WallPlane } from "../standalone/wall-plane.js";
import type { BoardEdit, BoardRun, SparseCells } from "./board-timeline.js";
import { createBoardCamera } from "./board-camera.js";
import { limitlessUpTo } from "./board-limits.js";
import { createBoardPinch } from "./board-pinch.js";
import { createBoardCanvas, type BoardCanvas } from "./board-canvas.js";
import { createEndlessCanvas, type EndlessCanvas } from "./board-endless-canvas.js";
import type { LoneCell } from "./board-endless-painters.js";
import {
    createRepeatingTiling,
    createTiledTiling,
    type EndlessPlace,
    type EndlessTiling,
    type RepeatingTiling,
} from "./board-endless.js";
import { createBoardWindow, type BoardWindow, type WindowFrame } from "./board-window.js";
import { createColorResolver } from "./canvas-cells.js";
import { boardPatternCells, boardPatterns, randomCells } from "./compare-board-patterns.js";
import { markPage } from "./compare-dom.js";
import { createCompareCellReadout, type InspectedBoard } from "./compare-cell-readout.js";
import { createComparePaintTools } from "./compare-paint-tools.js";
import { buildBoardThumbnailSvg, recordBoardStates } from "./compare-thumbnail.js";
import { matchesTilingSearch } from "./compare-tiling-options.js";
import { FilmstripPlayer, SETTLED_TICKS, type FilmstripPlayerState } from "./filmstrip-player.js";
import type { FilmstripTransportController } from "./compare-transport.js";
import {
    createWallPainting,
    type WallPainting,
    type WallDrawings,
    type WallPaintings,
} from "./compare-wall-painting.js";
import { createTilingPreviewThumbnail } from "../controls/tiling-preview.js";

const DEFAULT_THUMB_SIZE = 180;
/** Longest gap, in px, between the points sampled along a fast stroke. */
const STROKE_SAMPLE_PX = 4;
/** How much of a tiling a board shows: cells of about this width, up to a limit. */
const CELL_PX = 13;
const GALLERY_CELLS = 620;
const HERO_CELLS = 1200;
/** The most tiles an endless view shows, and the narrowest: drawing them all takes time. */
const ENDLESS_CELLS = 10_000;
const ENDLESS_CELL_PX = 10;
/** The space between boards, and under each for its caption, as in compare-panel.css. */
const BOARD_GAP = 6;
const CAPTION_HEIGHT = 40;
/** The narrowest board in three or more columns, and the lowest; past them a wall scrolls. */
const MIN_BOARD_WIDTH = 200;
const MIN_BOARD_HEIGHT = 140;
/**
 * The most cells a board shows along its longer side. The smallest boards a wall
 * usually has are 34 cells across, so past this some would run out of tiling,
 * close in, and show fewer cells than the others.
 */
const LONGEST_SIDE_CELLS = 32;
/** The space around cells that are brought into view, as a share of the view's height. */
const REVEAL_ROOM = 0.03;
/** Zoom per pixel scrolled; a trackpad pinch reports far smaller distances. */
const WHEEL_ZOOM = 0.0015;
const PINCH_ZOOM = 0.01;
/** Pixels in one line of wheel movement, for mice that report lines. */
const WHEEL_LINE_PX = 30;
const MANAGEMENT_BUSY_REASON = "Wait for the wall update to finish";

export interface FilmstripViewOptions {
    backend: SimulationBackend;
    /** The shared transport bar; `load` attaches each run's player to it. */
    transport: FilmstripTransportController;
    /** Resolver for the live-cell colour (tracks the selected rule's palette). */
    getLiveColor?: () => (state: number) => string;
    /** Rendered board size in px. */
    thumbSize?: number;
    /** Called when the focused board changes (null = gallery), e.g. to mirror the hash. */
    onFocusChange?: (geometry: string | null) => void;
    /** The current rule, for the painting tools. */
    getRule?: () => RuleDefinition | null;
    /** Called after a board was painted, rejoined, or changed by paint undo or redo. */
    onPaintingChange?: (geometry: string, byHistory: boolean) => void;
    /** Restart every board from this one's current cells. */
    onApplyToAll?: (geometry: string) => void;
    /** Where the add button goes, such as the wall's bar; above the boards by default. */
    addControlHome?: HTMLElement;
    /** Tiling catalog used by the selected-board replacement and wall-add pickers. */
    tilingOptions?: readonly TopologyOption[];
    /** Replace the selected board from the Inspector's visual picker. */
    onReplaceBoard?: (previousGeometry: string, nextGeometry: string) => void;
    /** Add a new tiling from the wall's searchable picker. */
    onAddBoard?: (geometry: string) => void;
    /** Whether a catalog tiling supports the currently selected rule. */
    isTilingAvailable?: (geometry: string) => boolean;
    /** Why the wall has no room for a tiling, or for it in another's place; null when it has. */
    whyDoesNotFit?: (geometry: string, replacing?: string) => string | null;
    /** The wall's limits, shown when no other tiling fits. */
    wallLimit?: () => string;
    /** Called after the shared generation index changes. */
    onFrameChange?: (frameIndex: number) => void;
}

/** Optional playback overrides applied right after a filmstrip is loaded. */
export interface FilmstripLoadOptions {
    /** Start playing immediately instead of waiting on the seed frame. */
    autoplay?: boolean;
    /** Seek to this generation after loading (e.g. a lively frame when paused). */
    initialFrame?: number;
    /** Transport speed multiplier to apply (must match a speed-selector option). */
    speedMultiplier?: number;
    /** Reuse existing board DOM when the incoming tiling set is unchanged. */
    preserveBoards?: boolean;
    /** Drawings to carry into this run, e.g. when only the other boards changed. */
    carried?: Partial<WallDrawings>;
    /** Boards to run from their own edits instead of the shared seed, by geometry. */
    drawings?: ReadonlyMap<string, readonly BoardEdit[]>;
}

export interface FilmstripViewController {
    element: HTMLElement;
    /** Render a filmstrip and reset playback to the seed frame (paused). */
    load(filmstrip: SeedFilmstripResult, options?: FilmstripLoadOptions): Promise<void>;
    /** Enlarge one board (speaker view) or return to the gallery (null). */
    focus(geometry: string | null): void;
    /** Mark the board that Inspector actions target without changing speaker focus. */
    setSelectedBoard(geometry: string | null): void;
    /** A board's non-zero cells at a generation, as shown: its painting included. */
    cellsAt(geometry: string, generation: number): Readonly<SparseCells>;
    /** The boards running on their own painting. */
    paintings(): WallPaintings;
    /** Those paintings, with the changes that can be undone and redone. */
    drawings(): WallDrawings;
    /** What a board's cells at a generation should run on when they are taken elsewhere. */
    runAt(geometry: string, generation: number): BoardRun;
    /** Whether the enlarged board is shown without its edge. */
    isEndless(): boolean;
    /** Show the enlarged board without its edge, where its tiling allows it. */
    openEndless(): void;
    /** Put cells on a board, as drawn at this generation; false when nothing changes. */
    drawBoard(
        geometry: string,
        generation: number,
        cells: Readonly<SparseCells>,
        run?: BoardRun,
    ): boolean;
    /** Zoom or move an enlarged board's view when some of these cells fall outside it. */
    revealCells(geometry: string, cells: Readonly<SparseCells>): void;
    /** Pause on a generation. */
    seek(generation: number): void;
    /** Act on a tool's key while a board is enlarged; false when it is not one. */
    handleToolKey(event: KeyboardEvent): boolean;
    /** Drop every painting, as when another run replaces this one. */
    clearPaintings(): void;
    /** Undo or redo the latest painting change; false when there is none. */
    undoPainting(): boolean;
    redoPainting(): boolean;
    /** Keep wall management visible but disabled while an authoritative rebuild is in flight. */
    setManagementBusy(busy: boolean): void;
    /**
     * Keep wall management visible but disabled after a failed authoritative
     * update. Pass null once a successful retry makes the wall current again.
     */
    setManagementBlocked(reason: string | null): void;
    /** Re-evaluate the add affordance after capacity inputs such as viewport width change. */
    refreshAddControl(): void;
    /**
     * Drop one board's slot in place, keeping every survivor's rendering and the
     * shared clock exactly where they are (no reload, no server round-trip).
     * Returns false if the board is not on the wall. If the removed board was the
     * hero, the view returns to the gallery first.
     */
    removeBoard(geometry: string): boolean;
    /** The shared clock's current generation index. */
    currentFrameIndex(): number;
    /** Persistent toolbelt shown under the boards in speaker view (null to clear). */
    setHeroToolbelt(node: HTMLElement | null): void;
    /**
     * Open the existing searchable visual picker for one selected board.
     * Returns false when that geometry is no longer on the wall.
     */
    openReplacePicker(geometry: string, anchor: HTMLElement): boolean;
    /** Close an open board tiling picker; returns whether one was open. */
    closeTilingPicker(): boolean;
    /**
     * Stop and unbind the shared clock, returning the transport to idle
     * (used when a loaded run config invalidates the current filmstrip —
     * the hidden boards must not keep playing on the old clock).
     */
    detachPlayer(): void;
    dispose(): void;
}

interface BoardEntry {
    tiling: TopologyFilmstrip;
    cell: HTMLElement;
    slot: HTMLElement;
    label: HTMLElement;
    countLabel: HTMLElement;
    /** Live cells over the generations played so far. */
    population: PopulationLine;
    expandGlyph: HTMLElement;
    /** The caption: names the board and enlarges it. */
    caption: HTMLButtonElement;
    /** Says a painted board is on its own, with the ways back. */
    paintedChip: HTMLElement;
    preview?: TopologyPreview;
    window?: BoardWindow;
    /** The part of the board on screen, and the height of the widest view it can have. */
    frame?: WindowFrame;
    tallest?: number;
    /** Every cell, in the form `shown` takes. */
    allCells?: ReadonlySet<string>;
    /** The cells on screen; unset until the board has a size. */
    shown?: ReadonlySet<string>;
    /** The cells a run plays for: once they are empty, the board is done. */
    watched?: ReadonlySet<string>;
    error?: string;
    /** The cells as seen; `svg` lies over them to find cells and mark them. */
    canvas?: BoardCanvas;
    svg?: SVGSVGElement;
}

/**
 * The enlarged board without its edge. The Kaleidoscope tool says whether its
 * drawing repeats or is there only once.
 */
interface EndlessView {
    geometry: string;
    tiling: EndlessTiling;
    plane: WallPlane;
    canvas: EndlessCanvas;
    /** The live cells of a drawing that is there only once, as last shown. */
    cells: readonly LoneCell[];
    inspected: EndlessPlace | null;
    /** What a kaleidoscope drawing needs; null on a tiling that never repeats. */
    repeats: EndlessRepeats | null;
}

interface EndlessRepeats {
    tiling: RepeatingTiling;
    plane: RepeatingPlane;
    /** One cell of every kind of copy, to count live cells by. */
    blockIds: ReadonlySet<string>;
}

/** The cell under the pointer. An endless view also says where it is. */
interface PointedCell {
    id: string;
    place?: EndlessPlace;
}

const SVG_NS = "http://www.w3.org/2000/svg";
/** The population line's size in viewBox units; one sample per unit of width. */
const POPULATION_WIDTH = 48;
const POPULATION_HEIGHT = 14;

interface PopulationLine {
    svg: SVGSVGElement;
    line: SVGPolylineElement;
    now: SVGCircleElement;
}

function createPopulationLine(): PopulationLine {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "compare-filmstrip-population");
    svg.setAttribute("viewBox", `-2 -2 ${POPULATION_WIDTH + 4} ${POPULATION_HEIGHT + 4}`);
    svg.setAttribute("aria-hidden", "true");
    const line = document.createElementNS(SVG_NS, "polyline");
    const now = document.createElementNS(SVG_NS, "circle");
    now.setAttribute("r", "1.8");
    svg.append(line, now);
    svg.style.visibility = "hidden";
    return { svg, line, now };
}

/** Plot `populationAt` from generation 0 to `furthest`, marking `index`. */
function drawPopulationLine(
    { svg, line, now }: PopulationLine,
    populationAt: (generation: number) => number,
    index: number,
    furthest: number,
): void {
    if (furthest < 1) {
        svg.style.visibility = "hidden";
        return;
    }
    const samples = Math.min(furthest, POPULATION_WIDTH);
    const generations = Array.from({ length: samples + 1 }, (_, sample) =>
        Math.round((sample * furthest) / samples),
    );
    const counts = generations.map(populationAt);
    const peak = Math.max(1, ...counts, populationAt(index));
    const x = (generation: number): number => (generation / furthest) * POPULATION_WIDTH;
    const y = (count: number): number => POPULATION_HEIGHT * (1 - count / peak);
    line.setAttribute(
        "points",
        generations
            .map(
                (generation, sample) =>
                    `${x(generation).toFixed(1)},${y(counts[sample] ?? 0).toFixed(1)}`,
            )
            .join(" "),
    );
    now.setAttribute("cx", x(index).toFixed(1));
    now.setAttribute("cy", y(populationAt(index)).toFixed(1));
    svg.style.visibility = "";
}

function el(tag: string, className: string, text?: string): HTMLElement {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) {
        node.textContent = text;
    }
    return node;
}

function element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attrs: Record<string, string> = {},
    children: Node[] = [],
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
        if (name === "textContent") node.textContent = value;
        else node.setAttribute(name, value);
    }
    node.append(...children);
    return node;
}

function sameTopologySpec(left: TopologySpec, right: TopologySpec): boolean {
    return (
        left.tiling_family === right.tiling_family &&
        left.adjacency_mode === right.adjacency_mode &&
        left.sizing_mode === right.sizing_mode &&
        left.width === right.width &&
        left.height === right.height &&
        left.patch_depth === right.patch_depth
    );
}

function isInside({ x, y }: PointPayload, frame: WindowFrame): boolean {
    return (
        Math.abs(x - frame.x - frame.width / 2) < frame.width / 2 &&
        Math.abs(y - frame.y - frame.height / 2) < frame.height / 2
    );
}

export function createFilmstripView(options: FilmstripViewOptions): FilmstripViewController {
    const thumbSize = options.thumbSize ?? DEFAULT_THUMB_SIZE;
    const getLiveColor = options.getLiveColor ?? (() => () => "var(--live, #1f2430)");
    const transport = options.transport;

    const root = el("div", "compare-filmstrip");
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", "Synchronized side-by-side filmstrip");

    const wallActions = el("div", "compare-filmstrip-wall-actions");
    const boardsArea = el("div", "compare-filmstrip-boards");
    boardsArea.setAttribute("role", "list");
    boardsArea.setAttribute("aria-label", "Compared tiling boards");
    const heroTools = el("div", "compare-hero-tools");
    heroTools.hidden = true;
    root.append(boardsArea, heroTools);
    if (options.addControlHome) {
        options.addControlHome.append(wallActions);
    } else {
        root.prepend(wallActions);
    }

    let player = new FilmstripPlayer();
    let unsubscribe: (() => void) | null = null;
    let loadRevision = 0;
    /** Whether the boards on show count corner neighbors too. */
    let cornerNeighbors = false;
    let boards: BoardEntry[] = [];
    let lastRenderedIndex = -1;
    let focusedGeometry: string | null = null;
    let selectedGeometry: string | null = null;
    let heroToolbelt: HTMLElement | null = null;
    let heroToolbeltParent: HTMLElement | null = null;
    let strokePointer: { id: number; x: number; y: number; start?: EndlessPlace } | null = null;
    let movePointer: { id: number; x: number; y: number } | null = null;
    /** The enlarged board's view. */
    const camera = createBoardCamera();
    const pinch = createBoardPinch();
    let endless: EndlessView | null = null;
    /** Whether the enlarged board has more to show in some direction. */
    let canMove = true;
    /** Set while a new run takes over the boards, when their drawings are not back yet. */
    let isChangingRun = false;
    const getPaintStates = (): readonly CellStateDefinition[] => options.getRule?.()?.states ?? [];
    const readout = createCompareCellReadout(getPaintStates);
    let managementBusy = false;
    let managementBlockedReason: string | null = null;

    const painting: WallPainting = createWallPainting({
        getBoard(geometry) {
            const entry = entryFor(geometry);
            return entry?.preview ? { tiling: entry.tiling, preview: entry.preview } : null;
        },
        onChange(geometry, byHistory): void {
            const entry = entryFor(geometry);
            if (entry) {
                renderBoard(entry, player.index);
            }
            paintTools.update();
            options.onPaintingChange?.(geometry, byHistory);
        },
    });
    const paintTools = createComparePaintTools({
        painting,
        getStates: getPaintStates,
        getPatterns: () => {
            const hero = heroEntry();
            const rule = options.getRule?.();
            return hero && rule ? boardPatterns(rule.name, hero.tiling) : [];
        },
        canRandomize: () => options.getRule?.()?.supports_randomize ?? false,
        getCopiesProblem: () => {
            const hero = heroEntry();
            if (!hero?.preview || painting.copiesOn(hero.tiling.geometry)) {
                return null;
            }
            if (!hero.preview.repeats) {
                return "Only for tilings that repeat: this board has no evenly spaced copies";
            }
            return isSameEverywhere(options.getRule?.()?.name ?? "")
                ? "This board is too small for copies"
                : "This rule turns about the middle of the board, so copies would not run alike";
        },
        getEndlessProblem: () => {
            const hero = heroEntry();
            if (!hero?.preview || painting.planeOf(hero.tiling.geometry)) {
                return null;
            }
            if (!isSameEverywhere(options.getRule?.()?.name ?? "")) {
                return "This rule turns about the middle of the board, so it only runs there";
            }
            return hero.preview.repeats
                ? "This board is too small to show how its tiling goes on"
                : "Not for this tiling yet: only the tiles on its board are known";
        },
        isEndless: () => endless !== null,
        onEndless: (isOn) => (isOn ? openEndless() : closeEndless()),
        onPattern: (id) => {
            const hero = heroEntry();
            const rule = options.getRule?.();
            if (hero && rule) {
                const cells = boardPatternCells(rule.name, hero.tiling, id);
                drawHero(cells);
                revealCells(hero.tiling.geometry, cells);
            }
        },
        onRandomize: () => {
            const { preview, frame } = heroEntry() ?? {};
            if (endless && frame && !painting.tool.kaleidoscope) {
                // Around the middle of the view, with room to spread.
                const { tiling, plane } = endless;
                const cells = tiling
                    .placesIn({
                        x: frame.x + frame.width / 4,
                        y: frame.y + frame.height / 4,
                        width: frame.width / 2,
                        height: frame.height / 2,
                    })
                    .map(({ key }) => ({ id: plane.idOf(key) }));
                drawHero(randomCells({ cells }, getPaintStates()));
            } else if (preview && focusedGeometry !== null) {
                // One cell of each kind of copy is enough: the others follow it.
                const block = painting.tool.kaleidoscope
                    ? painting.copiesOn(focusedGeometry)?.block
                    : undefined;
                const cells = block?.flatMap((index) => preview.cells[index] ?? []);
                drawHero(randomCells({ cells: cells ?? preview.cells }, getPaintStates()));
            }
        },
        onClear: () => drawHero({}),
        onZoom: zoomHero,
        canMove: () => canMove,
        onShowAll: () => moveHero(camera.showAll),
        onResetView: () => moveHero(camera.reset),
        onFind: findCells,
        onToolChange: () => {
            boardsArea.dataset.tool = painting.tool.kind;
            changeCopies();
        },
    });
    heroTools.append(readout.element);
    boardsArea.dataset.tool = painting.tool.kind;

    const slotResizes =
        typeof ResizeObserver === "undefined"
            ? null
            : new ResizeObserver((changes) => {
                  const resized = new Set(changes.map(({ target }) => target));
                  boards.filter(({ slot }) => resized.has(slot)).forEach(fitBoard);
              });
    const areaResizes =
        typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => arrangeGallery());
    areaResizes?.observe(boardsArea);
    // Looked up once: the board tones and the rules' colors are the same in both themes.
    const resolveColor = createColorResolver(root);

    function heroEntry(): BoardEntry | undefined {
        return focusedGeometry === null ? undefined : entryFor(focusedGeometry);
    }

    /** Whether a board runs without its rim, now or from a later drawing on, or is blank. */
    function canBeEndless({ tiling }: BoardEntry): boolean {
        const { geometry } = tiling;
        return (
            painting.planeOf(geometry) !== null &&
            (painting.isStroking() ||
                painting.latestRun(geometry) !== "board" ||
                painting.populationAt(tiling, player.index) === 0)
        );
    }

    /** What drawing on the enlarged board runs on. */
    function heroRun(): BoardRun {
        return painting.tool.kaleidoscope ? "kaleidoscope" : endless ? "endless" : "board";
    }

    function middleOf({ frame, preview }: BoardEntry): PointPayload {
        return frame
            ? { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 }
            : (preview?.center ?? { x: 0, y: 0 });
    }

    /** What to repeat of a drawing that does not repeat: the block in the middle of the view. */
    function cellsToRepeat(
        entry: BoardEntry,
        preview: TopologyPreview,
        { tiling, plane }: EndlessRepeats,
    ): SparseCells {
        const { keys, states } = painting.planeCellsAt(entry.tiling, player.index) ?? {
            keys: [],
            states: [],
        };
        const live = new Map([...keys].map((key, at) => [key, states[at] ?? 0]));
        const middle = middleOf(entry);
        const idOf = (index: number): string => preview.cells[index]?.id ?? "";
        const block = tiling.block.flatMap((index) => {
            const state = live.get(tiling.nearest(index, middle).key);
            return state ? [[idOf(index), state] as const] : [];
        });
        // A wave may have left the middle; then everything is copied.
        return Object.fromEntries(
            block.length > 0
                ? block
                : [...live].map(([key, state]) => [idOf(plane.copyOf(key).index), state]),
        );
    }

    /** What to keep of a drawing that repeats: its copy in the middle of the view. */
    function cellsToKeep(
        entry: BoardEntry,
        preview: TopologyPreview,
        { tiling, plane }: EndlessRepeats,
    ): SparseCells {
        const shown = painting.cellsAt(entry.tiling, player.index);
        const middle = middleOf(entry);
        return Object.fromEntries(
            tiling.block.flatMap((index) => {
                const state = shown[preview.cells[index]?.id ?? ""];
                const { key } = tiling.nearest(index, middle);
                return state ? [[plane.idOf(key), state] as const] : [];
            }),
        );
    }

    /** Without the board's edge, the Kaleidoscope tool also changes the drawing on show. */
    function changeCopies(): void {
        const hero = heroEntry();
        const repeats = endless?.repeats;
        if (!hero?.preview || !repeats || painting.populationAt(hero.tiling, player.index) === 0) {
            return;
        }
        const { geometry } = hero.tiling;
        const run = heroRun();
        if (
            (painting.runAt(geometry, player.index) === "kaleidoscope") ===
            (run === "kaleidoscope")
        ) {
            return;
        }
        finishStroke(true);
        const cells = (run === "kaleidoscope" ? cellsToRepeat : cellsToKeep)(
            hero,
            hero.preview,
            repeats,
        );
        inspect(hero, null);
        painting.draw(geometry, player.index, cells, run);
    }

    function openEndless(): void {
        const hero = heroEntry();
        const copies = hero && painting.copiesOn(hero.tiling.geometry);
        const plane = hero && painting.planeOf(hero.tiling.geometry);
        if (!hero?.preview || !plane || endless) {
            return;
        }
        const { preview } = hero;
        const { geometry } = hero.tiling;
        const repeats =
            copies && !("tiles" in plane)
                ? {
                      tiling: createRepeatingTiling(preview, copies, plane),
                      plane,
                      blockIds: new Set(
                          copies.block.flatMap((index) => preview.cells[index]?.id ?? []),
                      ),
                  }
                : null;
        const tiling = "tiles" in plane ? createTiledTiling(preview, plane) : repeats?.tiling;
        if (!tiling) {
            return;
        }
        if (!repeats) {
            // Left on from another board; here there is nothing it could copy.
            painting.tool.kaleidoscope = false;
        }
        const isEmpty = painting.populationAt(hero.tiling, player.index) === 0;
        if (!isEmpty && painting.runAt(geometry, player.index) === "board") {
            // From here on, the rim has no effect.
            if (repeats && painting.tool.kaleidoscope) {
                const cells = cellsToRepeat(hero, preview, repeats);
                painting.draw(geometry, player.index, cells, "kaleidoscope");
            } else {
                const cells = painting.cellsAt(hero.tiling, player.index);
                painting.draw(geometry, player.index, cells, "endless");
            }
        }
        readout.show(null, null);
        endless = {
            geometry,
            tiling,
            plane,
            canvas: createEndlessCanvas(preview, tiling, resolveColor),
            cells: [],
            inspected: null,
            repeats,
        };
        // Look around first, or draw where there is nothing to see.
        painting.tool.kind = isEmpty ? "pen" : "move";
        boardsArea.dataset.tool = painting.tool.kind;
        hero.slot.replaceChildren(endless.canvas.element);
        layOutEndless();
        renderBoard(hero, player.index);
        fitBoard(hero);
        paintTools.update();
    }

    /** Let the Kaleidoscope tool and the count follow the drawing, as after an undo. */
    function followDrawing(entry: BoardEntry, { repeats }: EndlessView, index: number): void {
        const { tool } = painting;
        const isFixed =
            isChangingRun ||
            painting.isStroking() ||
            painting.populationAt(entry.tiling, index) === 0;
        const isCopied = painting.runAt(entry.tiling.geometry, index) === "kaleidoscope";
        if (!isFixed && tool.kaleidoscope !== isCopied) {
            tool.kaleidoscope = isCopied;
            inspect(entry, null);
            paintTools.update();
        }
        if (repeats && tool.kaleidoscope) {
            entry.shown = repeats.blockIds;
            entry.watched = repeats.blockIds;
        } else {
            // Nothing leaves a view that can go anywhere, so every cell counts.
            delete entry.shown;
            delete entry.watched;
        }
    }

    /** Back to the board with its edge, and to the others, which catch up. */
    function closeEndless(): void {
        if (!endless) {
            return;
        }
        finishStroke(true);
        dropEndless();
        renderAllBoards(player.index);
        boards.forEach(fitBoard);
        paintTools.update();
    }

    function dropEndless(): void {
        endless = null;
        resetHeroView();
        layOutEndless();
    }

    function layOutEndless(): void {
        root.classList.toggle("compare-filmstrip--endless", endless !== null);
        arrangeGallery();
    }

    function drawHero(cells: Readonly<SparseCells>): void {
        if (focusedGeometry !== null) {
            painting.draw(focusedGeometry, player.index, cells, heroRun());
        }
    }

    function moveHero(change: () => void): void {
        const hero = heroEntry();
        if (hero) {
            change();
            fitBoard(hero);
        }
    }

    function zoomHero(factor: number, around?: { x: number; y: number }): void {
        moveHero(() => camera.zoom(factor, around));
    }

    /** The centers of these cells on the enlarged board, on its edge's far side too. */
    function centersOf(
        { preview }: BoardEntry,
        cells: Readonly<SparseCells>,
    ): readonly PointPayload[] {
        if (!endless) {
            return (preview?.cells ?? []).filter(({ id }) => cells[id]).map(({ center }) => center);
        }
        const { plane, tiling } = endless;
        return Object.keys(cells).flatMap((id) => {
            const key = plane.keyOf(id);
            return key === undefined ? [] : [tiling.placeOf(key).center];
        });
    }

    /** Bring these points into view, or where most of them are if they are too far apart. */
    function reveal({ frame, tallest = 0 }: BoardEntry, points: readonly PointPayload[]): void {
        if (!frame || points.length === 0) {
            return;
        }
        const widest = (tallest * frame.width) / frame.height;
        const around = (shown: readonly PointPayload[]): WindowFrame => {
            const xs = shown.map(({ x }) => x);
            const ys = shown.map(({ y }) => y);
            const left = xs.reduce((least, x) => Math.min(least, x), Infinity);
            const top = ys.reduce((least, y) => Math.min(least, y), Infinity);
            // One cell has a size too.
            const room = frame.height * REVEAL_ROOM;
            return {
                x: left - room,
                y: top - room,
                width: xs.reduce((most, x) => Math.max(most, x), -Infinity) - left + 2 * room,
                height: ys.reduce((most, y) => Math.max(most, y), -Infinity) - top + 2 * room,
            };
        };
        let part = around(points);
        if (part.width > widest || part.height > tallest) {
            const groups = new Map<string, PointPayload[]>();
            for (const point of points) {
                const column = Math.floor((point.x * 2) / widest);
                const key = `${column}:${Math.floor((point.y * 2) / tallest)}`;
                const group = groups.get(key);
                if (group) {
                    group.push(point);
                } else {
                    groups.set(key, [point]);
                }
            }
            part = around(
                [...groups.values()].reduce((most, group) =>
                    group.length > most.length ? group : most,
                ),
            );
        }
        moveHero(() => camera.reveal(part));
    }

    function revealCells(geometry: string, cells: Readonly<SparseCells>): void {
        const entry = entryFor(geometry);
        const frame = entry?.frame;
        if (
            !frame ||
            geometry !== focusedGeometry ||
            // Wherever the view is, it shows a copy.
            (endless && painting.tool.kaleidoscope)
        ) {
            return;
        }
        const centers = centersOf(entry, cells);
        if (centers.some((center) => !isInside(center, frame))) {
            reveal(entry, centers);
        }
    }

    /** Go to the pattern, wherever it is now. */
    function findCells(): void {
        const hero = heroEntry();
        if (hero && !(endless && painting.tool.kaleidoscope)) {
            reveal(hero, centersOf(hero, painting.cellsAt(hero.tiling, player.index)));
        }
    }

    function inspected(entry: BoardEntry): InspectedBoard | null {
        const { geometry } = entry.tiling;
        if (endless && entry.svg && !painting.tool.kaleidoscope) {
            // Only the cell and its neighbors, as the tiling has no end of others.
            const { plane, tiling, inspected: place } = endless;
            const around = place ? [place.key, ...plane.neighborsOf(place.key)] : [];
            return {
                cells: around.map(tiling.cellOf),
                neighbors: [around.slice(1).map((_, index) => index + 1)],
                svg: entry.svg,
                states: painting.cellsAt(entry.tiling, player.index),
            };
        }
        // A kaleidoscope board runs without a rim, so no cell there lacks neighbors.
        const copies =
            endless || painting.runAt(geometry, player.index) === "kaleidoscope"
                ? painting.copiesOn(geometry)
                : null;
        return entry.preview && entry.svg
            ? {
                  cells: entry.preview.cells,
                  neighbors: copies?.neighbors ?? entry.preview.neighbors,
                  svg: entry.svg,
                  states: painting.cellsAt(entry.tiling, player.index),
              }
            : null;
    }

    function refreshReadout(entry: BoardEntry): void {
        const board = readout.isShown() ? inspected(entry) : null;
        if (board) {
            readout.refresh(board);
        }
    }

    const managementDisabledReason = (): string | null =>
        managementBusy ? MANAGEMENT_BUSY_REASON : managementBlockedReason;
    let openTilingPicker: HTMLElement | null = null;

    function closeTilingPicker(): boolean {
        if (!openTilingPicker) return false;
        openTilingPicker.remove();
        openTilingPicker = null;
        markPage(root, "is-picking-tiling", false);
        return true;
    }

    function offerMove(isPossible: boolean): void {
        if (canMove !== isPossible) {
            canMove = isPossible;
            paintTools.update();
        }
    }

    /** Show the part of the tiling that fills the board, around where the seed lands. */
    function fitBoard(entry: BoardEntry): void {
        const { clientWidth: width, clientHeight: height } = entry.slot;
        if (!entry.svg || !entry.preview || width === 0 || height === 0) {
            return;
        }
        entry.window ??= createBoardWindow(entry.preview);
        const isHero = entry.tiling.geometry === focusedGeometry;
        const home = entry.window.frame(
            width,
            height,
            isHero
                ? Math.min(HERO_CELLS, (width * height) / CELL_PX ** 2)
                : (shorterSideCells(width, height) ** 2 * Math.max(width, height)) /
                      Math.min(width, height),
        );
        if (isHero && endless) {
            const { tiling, canvas } = endless;
            const cells = Math.min(ENDLESS_CELLS, (width * height) / ENDLESS_CELL_PX ** 2);
            entry.tallest = Math.sqrt((cells * tiling.cellArea * height) / width);
            entry.frame = camera.frame(home, limitlessUpTo(entry.tallest));
            offerMove(true);
            canvas.fit(entry.frame, width, height);
            renderCount(entry, player.index);
            return;
        }
        const limits = isHero ? entry.window.limits(width, height) : null;
        const frame = limits ? camera.frame(home, limits) : home;
        if (limits) {
            entry.tallest = limits.tallest;
            offerMove(limits.hasRoom(frame));
        }
        entry.frame = frame;
        entry.svg.setAttribute("viewBox", `${frame.x} ${frame.y} ${frame.width} ${frame.height}`);
        entry.canvas?.fit(frame, width, height);
        entry.allCells ??= new Set(entry.preview.cells.map(({ id }) => id));
        entry.shown = new Set(
            entry.preview.cells.filter(({ center }) => isInside(center, frame)).map(({ id }) => id),
        );
        // Looking closer, or elsewhere, does not make a run end sooner.
        entry.watched = isHero && !camera.isHome() ? entry.allCells : entry.shown;
        renderCount(entry, player.index);
    }

    /** Whether no live cell is inside the board's window. */
    function isBlank({ tiling, watched }: BoardEntry, index: number): boolean {
        return watched !== undefined && painting.populationAt(tiling, index, watched) === 0;
    }

    /** Whether a pattern that is still going has left the window, and stays out of it. */
    function hasLeft(entry: BoardEntry, index: number): boolean {
        for (let ahead = 0; ahead < SETTLED_TICKS; ahead += 1) {
            if (!isBlank(entry, index + ahead)) {
                return false;
            }
        }
        return (
            painting.populationAt(entry.tiling, index) > 0 &&
            !painting.isSettled(entry.tiling.geometry, index)
        );
    }

    /** The boards being compared: the small ones beside an enlarged board only keep it company. */
    function mainBoards(): readonly BoardEntry[] {
        const hero = heroEntry();
        return hero ? [hero] : boards;
    }

    /** The boards that run: beside an endless one, the others are out of sight and wait. */
    function runningBoards(): readonly BoardEntry[] {
        return endless ? mainBoards() : boards;
    }

    /** Nothing more to watch: the board repeats itself, or its pattern has left the window. */
    function isDone(entry: BoardEntry, index: number): boolean {
        return painting.isSettled(entry.tiling.geometry, index) || isBlank(entry, index);
    }

    /** How many cells a gallery board shows along its shorter side. */
    function shorterSideCells(width: number, height: number): number {
        return Math.min(Math.sqrt(GALLERY_CELLS), Math.min(width, height) / CELL_PX);
    }

    /** The largest board for a space: as long as every tiling can fill it, never cropped short. */
    function boardIn(width: number, height: number): { width: number; height: number } {
        const shorter = Math.min(width, height);
        const longest = (shorter * LONGEST_SIDE_CELLS) / shorterSideCells(width, height);
        return { width: Math.min(width, longest), height: Math.min(height, longest) };
    }

    /**
     * Pick the column count whose boards have the longest shorter side, which is
     * how much room a pattern has before it leaves. Boards too many to fit at a
     * readable size keep that size, and the wall scrolls.
     */
    function arrangeGallery(): void {
        const { clientWidth: width, clientHeight: height } = boardsArea;
        const count = boards.length;
        let best = Math.min(2, Math.max(1, count));
        let bestScore = -Infinity;
        let board = { width: 0, height: 0 };
        // Nothing can be measured while the wall is hidden.
        for (let columns = 1; width > 0 && height > 0 && columns <= count; columns += 1) {
            const rows = Math.ceil(count / columns);
            const space = {
                width: (width - BOARD_GAP * (columns - 1)) / columns,
                height: (height - BOARD_GAP * (rows - 1)) / rows - CAPTION_HEIGHT,
            };
            if (columns > 2 && space.width < MIN_BOARD_WIDTH) {
                break;
            }
            const fits = Math.min(space.width, space.height);
            const score = count % columns === 0 ? fits : fits * 0.93;
            if (score > bestScore) {
                bestScore = score;
                best = columns;
                board = boardIn(space.width, Math.max(space.height, MIN_BOARD_HEIGHT));
            }
        }
        boardsArea.style.setProperty("--wall-columns", String(best));
        if (board.height > 0) {
            boardsArea.style.setProperty("--board-width", `${Math.floor(board.width)}px`);
            boardsArea.style.setProperty(
                "--board-height",
                `${Math.floor(board.height) + CAPTION_HEIGHT}px`,
            );
        }
        boardsArea.style.setProperty("--wall-others", String(Math.max(1, count - 1)));
        boardsArea.style.setProperty("--wall-width", `${width}px`);
        boardsArea.style.setProperty("--wall-height", `${height}px`);
        // The outer size, which a scrollbar coming or going does not change.
        boardsArea.classList.toggle("is-wide", boardsArea.offsetWidth > boardsArea.offsetHeight);
        boardsArea.classList.toggle("is-alone", count === 1 || endless !== null);
    }

    /** Move the (panel-owned) toolbelt onto the current hero, or detach it. */
    function placeHeroToolbelt(): void {
        if (!heroToolbelt) {
            return;
        }
        const hero =
            focusedGeometry !== null
                ? boards.find((entry) => entry.tiling.geometry === focusedGeometry)
                : undefined;
        const home = hero ? heroTools : heroToolbeltParent;
        // Moving a node drops its focus, even to the place it already has.
        if (!home) {
            heroToolbelt.remove();
        } else if (heroToolbelt.parentElement !== home) {
            home.append(heroToolbelt);
        }
    }

    /** Toggle gallery/speaker classes and per-board focus affordances (no re-render). */
    function applyFocusLayout(): void {
        const speaker = focusedGeometry !== null;
        root.classList.toggle("compare-filmstrip--speaker", speaker);
        markPage(root, "has-enlarged-board", speaker);
        for (const entry of boards) {
            const isHero = speaker && entry.tiling.geometry === focusedGeometry;
            const isSelected = entry.tiling.geometry === selectedGeometry;
            entry.cell.classList.toggle("is-hero", isHero);
            entry.cell.classList.toggle("is-strip", speaker && !isHero);
            entry.cell.classList.toggle("is-selected", isSelected);
            entry.expandGlyph.hidden = isHero;
            if (isSelected) {
                entry.cell.setAttribute("aria-current", "true");
            } else {
                entry.cell.removeAttribute("aria-current");
            }
            entry.caption.title = isHero ? "Back to the wall" : "Enlarge this board";
            entry.caption.setAttribute(
                "aria-label",
                isHero
                    ? `${boardName(entry.tiling)}: back to the wall`
                    : `${boardName(entry.tiling)}: enlarge this board`,
            );
        }
        placeHeroToolbelt();
        paintTools.update();
        heroTools.hidden = !speaker;
        if (!speaker) {
            paintTools.element.remove();
        } else if (paintTools.element.parentElement !== heroTools) {
            heroTools.prepend(paintTools.element);
        }
    }

    function entryFor(geometry: string): BoardEntry | undefined {
        return boards.find((entry) => entry.tiling.geometry === geometry);
    }

    function canReuseBoards(filmstrip: SeedFilmstripResult): boolean {
        if (
            boards.length === 0 ||
            boards.length !== filmstrip.tilings.length ||
            cornerNeighbors !== Boolean(filmstrip.corner_neighbors)
        ) {
            return false;
        }
        return filmstrip.tilings.every((tiling, index) => {
            const current = boards[index]?.tiling;
            return (
                current !== undefined &&
                current.geometry === tiling.geometry &&
                sameTopologySpec(current.topology_spec, tiling.topology_spec)
            );
        });
    }

    /** The board's display name: friendly catalog label, geometry key fallback. */
    function boardName(tiling: TopologyFilmstrip): string {
        return tiling.label || tiling.geometry;
    }

    function focus(geometry: string | null): void {
        const next =
            geometry !== null && boards.some((entry) => entry.tiling.geometry === geometry)
                ? geometry
                : null;
        if (next === focusedGeometry) {
            return;
        }
        finishStroke(true);
        const wasEndless = endless !== null;
        dropEndless();
        // "Back to wall" leaves with the tools; its board's caption stays.
        const returnTo =
            next === null && heroTools.contains(document.activeElement) && focusedGeometry !== null
                ? entryFor(focusedGeometry)?.caption
                : undefined;
        focusedGeometry = next;
        if (next !== null) {
            selectedGeometry = next;
        }
        applyFocusLayout();
        returnTo?.focus();
        if (wasEndless) {
            renderAllBoards(player.index);
        }
        boards.forEach(fitBoard);
        options.onFocusChange?.(focusedGeometry);
    }

    function setSelectedBoard(geometry: string | null): void {
        selectedGeometry =
            geometry !== null && boards.some((entry) => entry.tiling.geometry === geometry)
                ? geometry
                : null;
        applyFocusLayout();
    }

    function showCells(
        { slot }: BoardEntry,
        canvas: BoardCanvas,
        svg: SVGSVGElement,
        disk: boolean,
    ): void {
        slot.classList.toggle("is-disk", disk);
        // Under the cells, so that they cover it when the view is closer.
        const note = disk
            ? [
                  el(
                      "p",
                      "compare-filmstrip-rim-note",
                      "The tiling goes on forever. This board stops at the rim.",
                  ),
              ]
            : [];
        slot.replaceChildren(...note, canvas.element, svg);
    }

    function renderBoard(entry: BoardEntry, index: number): void {
        const painted = painting.paintings().has(entry.tiling.geometry);
        entry.cell.classList.toggle("is-painted", painted);
        entry.paintedChip.hidden = !painted;
        if (entry.error) {
            entry.slot.textContent = entry.error.includes("limit") ? "too large" : "unavailable";
            entry.countLabel.textContent = "";
            entry.population.svg.style.visibility = "hidden";
            return;
        }
        const preview = entry.preview;
        if (!preview) {
            entry.slot.textContent = "…";
            return;
        }
        const isEndless = endless?.geometry === entry.tiling.geometry;
        if (isEndless && !isChangingRun && !canBeEndless(entry)) {
            // Undone or rejoined: these cells run on the board, with its rim.
            closeEndless();
            return;
        }
        const label = `${boardName(entry.tiling)} generation ${index}`;
        if (endless && isEndless) {
            followDrawing(entry, endless, index);
            endless.canvas.element.setAttribute("aria-label", `${label}, without an edge`);
            if (painting.tool.kaleidoscope) {
                endless.canvas.draw(painting.cellsAt(entry.tiling, index), getLiveColor());
            } else {
                endless.cells = loneCells(entry, endless, index);
                endless.canvas.drawOnce(endless.cells, getLiveColor());
            }
            refreshReadout(entry);
            renderCount(entry, index);
            return;
        }
        const cellsById = painting.cellsAt(entry.tiling, index);
        if (!entry.svg) {
            entry.svg = buildBoardThumbnailSvg(preview, {}, { size: thumbSize, label });
            recordBoardStates(entry.svg, cellsById, label);
            entry.canvas = createBoardCanvas(preview, resolveColor);
            entry.canvas.draw(cellsById, getLiveColor());
            showCells(entry, entry.canvas, entry.svg, preview.disk === true);
            fitBoard(entry);
        } else {
            recordBoardStates(entry.svg, cellsById, label);
            entry.canvas?.draw(cellsById, getLiveColor());
            if (entry.canvas && entry.svg.parentElement !== entry.slot) {
                showCells(entry, entry.canvas, entry.svg, preview.disk === true);
            }
        }
        if (entry.tiling.geometry === focusedGeometry) {
            refreshReadout(entry);
        }
        renderCount(entry, index);
    }

    /** The live cells of a drawing that is on the endless tiling once. */
    function loneCells(
        { tiling: board }: BoardEntry,
        { tiling }: EndlessView,
        index: number,
    ): readonly LoneCell[] {
        const live = painting.planeCellsAt(board, index);
        return live
            ? Array.from(live.keys, (key, at) => ({
                  ...tiling.placeOf(key),
                  state: live.states[at] ?? 0,
              }))
            : [];
    }

    /** How many cells are live, and why there may be fewer to see. */
    function countText({ tiling, shown, frame }: BoardEntry, index: number): string {
        const live = painting.populationAt(tiling, index, shown);
        const isHeroEndless = endless?.geometry === tiling.geometry;
        if (isHeroEndless && painting.isFull(tiling.geometry, index)) {
            return `${live} live, too many to go on`;
        }
        if (live === 0 && index > 0) {
            return painting.populationAt(tiling, index) > 0 ? "out of view" : "extinct";
        }
        if (endless && isHeroEndless && painting.tool.kaleidoscope) {
            return `${live} live in each copy`;
        }
        const isAway =
            endless &&
            isHeroEndless &&
            frame &&
            live > 0 &&
            !endless.cells.some(({ center }) => isInside(center, frame));
        return isAway ? `${live} live, out of view` : `${live} live`;
    }

    /** The live cells on screen, and their line over the generations played so far. */
    function renderCount(entry: BoardEntry, index: number): void {
        const { tiling, shown } = entry;
        entry.countLabel.textContent = countText(entry, index);
        drawPopulationLine(
            entry.population,
            (generation) => painting.populationAt(tiling, generation, shown),
            index,
            Math.max(index, player.state.furthest),
        );
    }

    function renderAllBoards(index: number): void {
        for (const entry of runningBoards()) {
            renderBoard(entry, index);
        }
        lastRenderedIndex = index;
    }

    // The view subscribes to the player only for rendering; the transport owns the
    // controls and the clock, subscribing to the same player independently.
    function onPlayerIndex(state: FilmstripPlayerState): void {
        if (state.index !== lastRenderedIndex) {
            renderAllBoards(state.index);
        }
        options.onFrameChange?.(state.index);
    }

    function detachCurrentPlayer(): void {
        transport.detach();
        unsubscribe?.();
        unsubscribe = null;
        lastRenderedIndex = -1;
    }

    function cellAt(
        { slot, preview, frame }: BoardEntry,
        x: number,
        y: number,
        target?: EventTarget | null,
    ): PointedCell | null {
        if (endless && slot.contains(endless.canvas.element)) {
            const box = slot.getBoundingClientRect();
            const isOnBoard = x >= box.left && x < box.right && y >= box.top && y < box.bottom;
            const place =
                frame && isOnBoard
                    ? endless.tiling.at(
                          frame.x + ((x - box.left) / box.width) * frame.width,
                          frame.y + ((y - box.top) / box.height) * frame.height,
                      )
                    : null;
            const { plane, repeats } = endless;
            const id =
                place &&
                (repeats && painting.tool.kaleidoscope
                    ? preview?.cells[repeats.plane.copyOf(place.key).index]?.id
                    : plane.idOf(place.key));
            return place && id ? { id, place } : null;
        }
        const pressed = target === undefined ? document.elementFromPoint(x, y) : target;
        const cell = pressed instanceof Element ? pressed.closest("[data-cell-id]") : null;
        const id = cell && slot.contains(cell) ? cell.getAttribute("data-cell-id") : null;
        return id === null ? null : { id };
    }

    function inspect(entry: BoardEntry, cell: PointedCell | null): void {
        if (endless) {
            endless.inspected = cell?.place ?? null;
            endless.canvas.mark(endless.inspected);
        }
        readout.show(cell?.id ?? null, inspected(entry));
    }

    /** Start the next enlarged board from its own window, with nothing inspected. */
    function resetHeroView(): void {
        movePointer = null;
        pinch.reset();
        camera.reset();
        readout.show(null, null);
    }

    function finishStroke(commit: boolean): void {
        if (!strokePointer) {
            return;
        }
        strokePointer = null;
        player.hold(false);
        if (commit) {
            painting.endStroke();
        } else {
            painting.cancelStroke();
            renderAllBoards(player.index);
        }
    }

    /** Turn presses and drags on a board's cells into strokes. */
    function bindPainting(entry: BoardEntry): void {
        const { slot } = entry;
        slot.addEventListener("pointerdown", (event) => {
            const { geometry } = entry.tiling;
            const isHero = focusedGeometry === geometry;
            if (isHero && pinch.press(event)) {
                // What the first finger began was not meant as drawing.
                finishStroke(false);
                movePointer = null;
                slot.setPointerCapture?.(event.pointerId);
                return;
            }
            const { kind } = painting.tool;
            const isMoving = event.button === 1 || (event.button === 0 && kind === "move");
            if (isHero && isMoving && !strokePointer) {
                // Also keeps the middle button from scrolling the page.
                event.preventDefault();
                movePointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
                slot.setPointerCapture?.(event.pointerId);
                return;
            }
            if (event.button !== 0 || strokePointer || (focusedGeometry !== null && !isHero)) {
                return;
            }
            const cell = cellAt(entry, event.clientX, event.clientY, event.target);
            if (isHero && kind === "inspect") {
                inspect(entry, cell);
                return;
            }
            const isAlone = endless !== null && !painting.tool.kaleidoscope;
            const onPlane =
                isAlone && endless && entry.frame
                    ? new Set(endless.tiling.placesIn(entry.frame).map(({ key }) => key))
                    : undefined;
            if (
                cell === null ||
                !painting.beginStroke(geometry, player.index, cell.id, {
                    toggle: !isHero,
                    ...(onPlane ? { onPlane } : {}),
                })
            ) {
                return;
            }
            strokePointer = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                ...(cell.place ? { start: cell.place } : {}),
            };
            slot.setPointerCapture?.(event.pointerId);
            player.hold(true);
            renderBoard(entry, player.index);
        });
        slot.addEventListener("pointermove", (event) => {
            const pinched = pinch.move(event);
            if (pinched && entry.frame) {
                const { from, to, factor } = pinched;
                const { frame } = entry;
                const box = slot.getBoundingClientRect();
                const perPixel = frame.width / Math.max(1, box.width);
                // The same point of the board stays between the fingers.
                camera.move((from.x - to.x) * perPixel, (from.y - to.y) * perPixel);
                zoomHero(factor, {
                    x: frame.x + (from.x - box.left) * perPixel,
                    y: frame.y + (from.y - box.top) * perPixel,
                });
                return;
            }
            if (movePointer?.id === event.pointerId && entry.frame) {
                const perPixel = entry.frame.width / Math.max(1, slot.clientWidth);
                camera.move(
                    (movePointer.x - event.clientX) * perPixel,
                    (movePointer.y - event.clientY) * perPixel,
                );
                movePointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
                fitBoard(entry);
                return;
            }
            if (strokePointer?.id !== event.pointerId) {
                return;
            }
            const { x, y, start } = strokePointer;
            const { kind } = painting.tool;
            const dx = event.clientX - x;
            const dy = event.clientY - y;
            const samples = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STROKE_SAMPLE_PX));
            for (let sample = 1; sample <= samples; sample += 1) {
                const along = sample / samples;
                const cell = cellAt(entry, x + dx * along, y + dy * along);
                if (cell) {
                    // Without an edge, only the view knows how far apart the ends are.
                    const cells =
                        endless && start && cell.place && (kind === "line" || kind === "rectangle")
                            ? endless.tiling[kind](start, cell.place)
                            : undefined;
                    const copied = painting.tool.kaleidoscope && endless?.repeats?.plane;
                    const path = copied ? cells?.map((key) => copied.copyOf(key).index) : cells;
                    painting.extendStroke(cell.id, path);
                }
            }
            strokePointer = { ...strokePointer, x: event.clientX, y: event.clientY };
            renderBoard(entry, player.index);
        });
        const finish = (event: PointerEvent, commit: boolean): void => {
            pinch.release(event);
            if (movePointer?.id === event.pointerId) {
                movePointer = null;
            }
            if (strokePointer?.id === event.pointerId) {
                finishStroke(commit);
            }
        };
        slot.addEventListener("pointerup", (event) => finish(event, true));
        // The browser took the gesture over, as when a finger scrolls the wall.
        slot.addEventListener("pointercancel", (event) => finish(event, false));
        slot.addEventListener("contextmenu", (event) => {
            const cell = cellAt(entry, event.clientX, event.clientY, event.target);
            if (focusedGeometry === entry.tiling.geometry && cell !== null) {
                event.preventDefault();
                inspect(entry, cell);
            }
        });
        slot.addEventListener(
            "wheel",
            (event) => {
                const { frame } = entry;
                if (focusedGeometry !== entry.tiling.geometry || !frame) {
                    return;
                }
                event.preventDefault();
                const box = slot.getBoundingClientRect();
                const distance =
                    event.deltaMode === WheelEvent.DOM_DELTA_PIXEL
                        ? event.deltaY
                        : event.deltaY * WHEEL_LINE_PX;
                zoomHero(Math.exp(distance * (event.ctrlKey ? PINCH_ZOOM : WHEEL_ZOOM)), {
                    x: frame.x + ((event.clientX - box.left) / box.width) * frame.width,
                    y: frame.y + ((event.clientY - box.top) / box.height) * frame.height,
                });
            },
            { passive: false },
        );
    }

    function createPaintedChip(tiling: TopologyFilmstrip): HTMLElement {
        const { geometry } = tiling;
        const action = (label: string, title: string, onClick: () => void): HTMLButtonElement => {
            const button = element("button", {
                class: "compare-painted-action",
                type: "button",
                title,
                "aria-label": `${label}: ${boardName(tiling)}`,
                textContent: label,
            });
            button.addEventListener("click", onClick);
            return button;
        };
        const chip = element(
            "div",
            {
                class: "compare-painted-chip",
                role: "group",
                "aria-label": `${boardName(tiling)} is on its own`,
            },
            [
                element("span", { class: "compare-painted-label", textContent: "On its own" }),
                action("Rejoin", "Drop the painting and return to the shared run", () =>
                    painting.rejoin(geometry),
                ),
                action("Apply to all", "Restart every board from this pattern", () =>
                    options.onApplyToAll?.(geometry),
                ),
            ],
        );
        chip.hidden = true;
        return chip;
    }

    function teardownRun(): void {
        detachCurrentPlayer();
        slotResizes?.disconnect();
        boards = [];
        // A fresh run starts in the gallery; silent so it doesn't fire onFocusChange.
        focusedGeometry = null;
        dropEndless();
        root.classList.remove("compare-filmstrip--speaker");
        markPage(root, "has-enlarged-board", false);
        // The selected-tiling actions belong to the Inspector in gallery and
        // loading states. Return the same DOM node before old board slots are
        // replaced so it never becomes detached during a wall transition.
        placeHeroToolbelt();
    }

    function detachPlayer(): void {
        loadRevision += 1;
        finishStroke(false);
        detachCurrentPlayer();
    }

    function openBoardTilingPicker(anchor: HTMLElement, tiling?: TopologyFilmstrip): void {
        const pickerKey = tiling?.geometry ?? "add";
        if (openTilingPicker?.dataset.geometry === pickerKey) {
            closeTilingPicker();
            return;
        }
        closeTilingPicker();
        const adding = tiling === undefined;
        const pickerLabel = adding ? "Add tiling" : `Replace ${boardName(tiling)}`;
        const picker = element("div", {
            class: ["compare-board-tiling-picker", adding ? "is-add-picker" : ""]
                .filter(Boolean)
                .join(" "),
            role: "dialog",
            "aria-label": pickerLabel,
        });
        picker.dataset.geometry = pickerKey;
        const close = element("button", {
            class: "compare-board-tiling-picker-close",
            type: "button",
            textContent: "×",
            "aria-label": "Close tiling picker",
        });
        const header = element("div", { class: "compare-board-tiling-picker-header" }, [
            element("strong", { textContent: adding ? "Add tiling" : "Replace tiling" }),
            close,
        ]);
        const search = element("input", {
            class: "compare-board-tiling-picker-search",
            type: "search",
            placeholder: "Search tilings",
            "aria-label": "Search tilings",
        });
        const list = element("div", { class: "compare-board-tiling-picker-list" });
        const renderChoices = (): void => {
            list.replaceChildren();
            for (const option of options.tilingOptions ?? []) {
                if (!matchesTilingSearch(search.value, option.value, option)) continue;
                const choice = element("button", {
                    class: "compare-board-tiling-choice",
                    type: "button",
                });
                const disabledReason = managementDisabledReason();
                const isCurrent = option.value === tiling?.geometry;
                const isDuplicate = boards.some(
                    (board) =>
                        board.tiling.geometry === option.value &&
                        board.tiling.geometry !== tiling?.geometry,
                );
                const isIncompatible = options.isTilingAvailable?.(option.value) === false;
                const unavailableReason =
                    disabledReason ??
                    (isCurrent
                        ? `${option.label} is the current tiling`
                        : isDuplicate
                          ? `${option.label} is already on the wall`
                          : isIncompatible
                            ? `${option.label} is incompatible with the selected rule`
                            : (options.whyDoesNotFit?.(option.value, tiling?.geometry) ?? null));
                choice.disabled = unavailableReason !== null;
                choice.title =
                    unavailableReason ?? (adding ? `Add ${option.label}` : `Use ${option.label}`);
                choice.classList.toggle("is-current", option.value === tiling?.geometry);
                choice.append(
                    element(
                        "span",
                        { class: "compare-board-tiling-choice-thumb", "aria-hidden": "true" },
                        [createTilingPreviewThumbnail(option)],
                    ),
                    element("span", { class: "compare-board-tiling-choice-copy" }, [
                        element("span", { textContent: option.label }),
                        element("small", { textContent: option.group }),
                    ]),
                );
                choice.addEventListener("click", () => {
                    if (tiling) {
                        if (option.value !== tiling.geometry) {
                            options.onReplaceBoard?.(tiling.geometry, option.value);
                        }
                    } else {
                        options.onAddBoard?.(option.value);
                    }
                    closeTilingPicker();
                });
                list.append(choice);
            }
        };
        close.addEventListener("click", closeTilingPicker);
        search.addEventListener("input", renderChoices);
        picker.append(header, search, list);
        anchor.append(picker);
        openTilingPicker = picker;
        markPage(root, "is-picking-tiling", true);
        renderChoices();
        search.focus();
    }

    function openReplacePicker(geometry: string, anchor: HTMLElement): boolean {
        const entry = entryFor(geometry);
        if (!entry || !options.tilingOptions || !options.onReplaceBoard) {
            return false;
        }
        openBoardTilingPicker(anchor, entry.tiling);
        return true;
    }

    function updateAddControlState(addButton: HTMLButtonElement): void {
        const disabledReason = managementDisabledReason();
        const candidates = (options.tilingOptions ?? []).filter(
            ({ value }) =>
                !boards.some((board) => board.tiling.geometry === value) &&
                options.isTilingAvailable?.(value) !== false,
        );
        const hasRoom = candidates.some(({ value }) => !options.whyDoesNotFit?.(value));
        addButton.disabled = disabledReason !== null || !hasRoom;
        addButton.title =
            disabledReason ??
            (hasRoom
                ? "Add another tiling to the wall"
                : candidates.length === 0
                  ? "All compatible tilings are already on the wall"
                  : `No other tiling fits. ${options.wallLimit?.() ?? ""}`.trim());
    }

    function createAddControl(): void {
        if (!options.tilingOptions || !options.onAddBoard) {
            return;
        }
        const anchor = el("div", "compare-filmstrip-add-anchor");
        const addButton = element("button", {
            class: "compare-filmstrip-add",
            type: "button",
            "aria-label": "Add tiling",
        });
        addButton.append(
            element("span", {
                class: "compare-filmstrip-add-glyph",
                textContent: "+",
                "aria-hidden": "true",
            }),
            element("span", { textContent: "Add tiling" }),
        );
        updateAddControlState(addButton);
        addButton.addEventListener("click", (event) => {
            event.stopPropagation();
            openBoardTilingPicker(anchor);
        });
        anchor.append(addButton);
        wallActions.append(anchor);
    }

    function refreshManagementControls(): void {
        const addButton = wallActions.querySelector<HTMLButtonElement>(".compare-filmstrip-add");
        if (addButton) {
            updateAddControlState(addButton);
        } else {
            createAddControl();
        }
    }

    function createBoardEntry(tiling: TopologyFilmstrip): BoardEntry {
        const slot = el("div", "compare-filmstrip-slot", "…");
        const label = el("span", "compare-filmstrip-label", boardName(tiling));
        const countLabel = el("span", "compare-filmstrip-count");
        const population = createPopulationLine();
        const cell = el("div", "compare-filmstrip-board");
        cell.setAttribute("role", "listitem");
        // The caption (name, live count, an expand affordance) stays visible so
        // the wall explains itself at rest, and enlarges the board.
        const expandGlyph = el("span", "compare-filmstrip-expand", "⤢");
        expandGlyph.setAttribute("aria-hidden", "true");
        const caption = element(
            "button",
            { class: "compare-filmstrip-board-chrome", type: "button" },
            [label, countLabel, population.svg, expandGlyph],
        );
        const paintedChip = createPaintedChip(tiling);
        cell.append(paintedChip, slot, caption);
        caption.addEventListener("click", () => {
            focus(focusedGeometry === tiling.geometry ? null : tiling.geometry);
        });
        // In speaker view the small boards are for choosing, not for painting.
        slot.addEventListener("click", () => {
            if (focusedGeometry !== null && focusedGeometry !== tiling.geometry) {
                focus(tiling.geometry);
            }
        });
        boardsArea.append(cell);
        slotResizes?.observe(slot);
        const entry: BoardEntry = {
            tiling,
            cell,
            slot,
            label,
            countLabel,
            population,
            expandGlyph,
            caption,
            paintedChip,
        };
        bindPainting(entry);
        return entry;
    }

    function syncReusedBoards(filmstrip: SeedFilmstripResult): void {
        for (const [index, entry] of boards.entries()) {
            const tiling = filmstrip.tilings[index]!;
            entry.tiling = tiling;
            entry.label.textContent = boardName(tiling);
            if (entry.preview) {
                delete entry.error;
            }
        }
    }

    async function ensurePreview(
        entry: BoardEntry,
        drawing: readonly BoardEdit[] | undefined,
        isCurrent: () => boolean,
    ): Promise<void> {
        const show = (): void => {
            if (drawing && entry.preview && isCurrent()) {
                painting.start(entry.tiling.geometry, drawing);
            }
            renderBoard(entry, player.index);
            if (entry.tiling.geometry === focusedGeometry) {
                paintTools.update();
            }
        };
        if (entry.preview && !entry.error) {
            show();
            return;
        }
        const spec = entry.tiling.topology_spec;
        try {
            entry.preview = await options.backend.previewTopology({
                geometry: entry.tiling.geometry,
                width: spec.width,
                height: spec.height,
                ...(spec.patch_depth === undefined ? {} : { patch_depth: spec.patch_depth }),
                ...(cornerNeighbors ? { corner_neighbors: true } : {}),
            });
            delete entry.error;
        } catch (error) {
            entry.error = error instanceof Error ? error.message : String(error);
        }
        show();
    }

    async function load(
        filmstrip: SeedFilmstripResult,
        loadOptions?: FilmstripLoadOptions,
    ): Promise<void> {
        const revision = ++loadRevision;
        closeTilingPicker();
        finishStroke(false);
        const reuseBoards = Boolean(loadOptions?.preserveBoards) && canReuseBoards(filmstrip);
        if (reuseBoards) {
            detachCurrentPlayer();
            syncReusedBoards(filmstrip);
        } else {
            teardownRun();
            boardsArea.replaceChildren();
            boards = filmstrip.tilings.map((tiling) => createBoardEntry(tiling));
            arrangeGallery();
        }
        cornerNeighbors = Boolean(filmstrip.corner_neighbors);
        wallActions.querySelector(".compare-filmstrip-add-anchor")?.remove();
        createAddControl();
        const nextPlayer = new FilmstripPlayer({
            isSettled: (index) => runningBoards().every((entry) => isDone(entry, index)),
            isBlank: (index) => runningBoards().every((entry) => isBlank(entry, index)),
            hasLeft: (index) => mainBoards().some((entry) => hasLeft(entry, index)),
            // Starting over would take a painting away after a few seconds.
            canRestart: () => painting.paintings().size === 0,
            isStuck: (index) => endless !== null && painting.isFull(endless.geometry, index),
        });
        player = nextPlayer;
        // Kept boards get their drawings back below, before anything is shown.
        isChangingRun = true;
        painting.reset(filmstrip.rule_name, loadOptions?.carried);
        paintTools.reset();

        unsubscribe = nextPlayer.subscribe(onPlayerIndex);
        transport.attach(nextPlayer);
        // Prime the (still "…") board skeletons before previews load.
        onPlayerIndex(nextPlayer.state);
        applyFocusLayout();

        const isCurrent = (): boolean => revision === loadRevision && player === nextPlayer;
        const previews = boards.map((entry) =>
            ensurePreview(entry, loadOptions?.drawings?.get(entry.tiling.geometry), isCurrent),
        );
        isChangingRun = false;
        const hero = heroEntry();
        if (endless && hero) {
            renderBoard(hero, player.index);
        }
        await Promise.all(previews);
        if (!isCurrent()) {
            return;
        }

        // Optional post-load playback overrides (used by the featured demo).
        if (loadOptions?.speedMultiplier !== undefined) {
            transport.setSpeed(loadOptions.speedMultiplier);
        }
        if (loadOptions?.initialFrame !== undefined) {
            nextPlayer.seek(loadOptions.initialFrame);
        }
        if (loadOptions?.autoplay) {
            nextPlayer.play();
        }
    }

    return {
        element: root,
        load,
        focus,
        setSelectedBoard,
        cellsAt(geometry, generation): Readonly<SparseCells> {
            const entry = entryFor(geometry);
            return entry ? painting.cellsAt(entry.tiling, generation) : {};
        },
        paintings: () => painting.paintings(),
        drawings: () => painting.drawings(),
        runAt(geometry, generation): BoardRun {
            const run = painting.runAt(geometry, generation);
            // Before its edge was taken away, a board's cells still lead up to that.
            return run === "board" && painting.latestRun(geometry) !== "board" ? "endless" : run;
        },
        isEndless: () => endless !== null,
        openEndless,
        drawBoard: painting.draw,
        revealCells,
        seek: (generation) => player.seek(generation),
        handleToolKey: (event) =>
            focusedGeometry !== null && !strokePointer && paintTools.handleKey(event),
        clearPaintings(): void {
            finishStroke(false);
            boards.forEach(({ tiling }) => painting.forget(tiling.geometry));
        },
        undoPainting: () => painting.undo(),
        redoPainting: () => painting.redo(),
        setManagementBusy(busy: boolean): void {
            managementBusy = busy;
            if (busy) {
                closeTilingPicker();
            }
            refreshManagementControls();
        },
        setManagementBlocked(reason: string | null): void {
            managementBlockedReason = reason;
            if (reason) {
                closeTilingPicker();
            }
            refreshManagementControls();
        },
        refreshAddControl(): void {
            const addButton =
                wallActions.querySelector<HTMLButtonElement>(".compare-filmstrip-add");
            if (addButton) {
                updateAddControlState(addButton);
            } else {
                createAddControl();
            }
        },
        removeBoard(geometry: string): boolean {
            const index = boards.findIndex((entry) => entry.tiling.geometry === geometry);
            if (index < 0) {
                return false;
            }
            const removedEntry = boards[index]!;
            const activeElement =
                document.activeElement instanceof HTMLElement ? document.activeElement : null;
            const restoreBoardFocus =
                activeElement !== null &&
                (removedEntry.cell.contains(activeElement) ||
                    (focusedGeometry === geometry && heroTools.contains(activeElement)));
            const restoreAddFocus =
                activeElement !== null && openTilingPicker?.contains(activeElement) === true;
            // Management refreshes must never leave a detached picker in the
            // controller. The stable Add anchor remains in place and can reopen
            // the picker on the very next activation.
            closeTilingPicker();
            finishStroke(false);
            // Dropping the hero returns to the gallery before its slot vanishes.
            if (focusedGeometry === geometry) {
                focus(null);
            }
            boards.splice(index, 1);
            removedEntry.cell.remove();
            slotResizes?.unobserve(removedEntry.slot);
            arrangeGallery();
            painting.forget(geometry);
            paintTools.update();
            // Survivors keep their frames and the clock keeps ticking; just
            // refresh capacity affordances and re-lay-out the stage.
            refreshManagementControls();
            applyFocusLayout();
            if (restoreBoardFocus) {
                const successor = boards[Math.min(index, boards.length - 1)];
                successor?.caption.focus();
            } else if (restoreAddFocus) {
                wallActions.querySelector<HTMLButtonElement>(".compare-filmstrip-add")?.focus();
            }
            return true;
        },
        currentFrameIndex: () => player.index,
        setHeroToolbelt(node: HTMLElement | null): void {
            if (heroToolbelt && heroToolbelt !== node) {
                heroToolbelt.remove();
                heroToolbeltParent = null;
            }
            if (!heroToolbelt && node) {
                heroToolbeltParent = node.parentElement;
            }
            heroToolbelt = node;
            placeHeroToolbelt();
        },
        openReplacePicker,
        closeTilingPicker,
        detachPlayer,
        dispose(): void {
            closeTilingPicker();
            loadRevision += 1;
            teardownRun();
            areaResizes?.disconnect();
            wallActions.remove();
            root.remove();
        },
    };
}
