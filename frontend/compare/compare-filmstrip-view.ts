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

import type { SimulationBackend } from "../types/controller.js";
import type {
    CellStateDefinition,
    SeedFilmstripResult,
    TopologyFilmstrip,
    TopologyOption,
    TopologyPreview,
    TopologySpec,
} from "../types/domain.js";
import type { SparseCells } from "./board-timeline.js";
import { createBoardWindow, type BoardWindow } from "./board-window.js";
import { createComparePaintTools } from "./compare-paint-tools.js";
import { buildBoardThumbnailSvg, updateBoardThumbnailSvg } from "./compare-thumbnail.js";
import { FilmstripPlayer, type FilmstripPlayerState } from "./filmstrip-player.js";
import type { FilmstripTransportController } from "./compare-transport.js";
import {
    createWallPainting,
    type WallPainting,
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
const LINE_PX = 0.8;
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
    /** The current rule's states, for the painting tools. */
    getPaintStates?: () => readonly CellStateDefinition[];
    /** Called after a board was painted, rejoined, or changed by paint undo or redo. */
    onPaintingChange?: (geometry: string) => void;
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
    /** Whether the wall currently has capacity for another board. */
    canAddBoard?: () => boolean;
    /** Explanation shown when adding is disabled by the wall capacity policy. */
    addBoardDisabledReason?: () => string;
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
    /** Paintings to carry into this run, e.g. when only the other boards changed. */
    paintings?: WallPaintings;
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
    expandGlyph: HTMLElement;
    /** The caption: names the board and enlarges it. */
    caption: HTMLButtonElement;
    /** Says a painted board is on its own, with the ways back. */
    paintedChip: HTMLElement;
    preview?: TopologyPreview;
    window?: BoardWindow;
    /** The cells inside the window; unset until the board has a size. */
    shown?: ReadonlySet<string>;
    error?: string;
    svg?: SVGSVGElement;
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
    let boards: BoardEntry[] = [];
    let lastRenderedIndex = -1;
    let focusedGeometry: string | null = null;
    let selectedGeometry: string | null = null;
    let heroToolbelt: HTMLElement | null = null;
    let heroToolbeltParent: HTMLElement | null = null;
    let strokePointer: { id: number; x: number; y: number } | null = null;
    let managementBusy = false;
    let managementBlockedReason: string | null = null;

    const painting: WallPainting = createWallPainting({
        getBoard(geometry) {
            const entry = entryFor(geometry);
            return entry?.preview ? { tiling: entry.tiling, preview: entry.preview } : null;
        },
        onChange(geometry): void {
            const entry = entryFor(geometry);
            if (entry) {
                renderBoard(entry, player.index);
            }
            paintTools.update();
            options.onPaintingChange?.(geometry);
        },
    });
    const paintTools = createComparePaintTools({
        painting,
        getStates: () => options.getPaintStates?.() ?? [],
        onClear: () => {
            if (focusedGeometry !== null) {
                painting.clear(focusedGeometry, player.index);
            }
        },
    });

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

    const managementDisabledReason = (): string | null =>
        managementBusy ? MANAGEMENT_BUSY_REASON : managementBlockedReason;
    let openTilingPicker: HTMLElement | null = null;

    function closeTilingPicker(): boolean {
        if (!openTilingPicker) return false;
        openTilingPicker.remove();
        openTilingPicker = null;
        return true;
    }

    /** Show the part of the tiling that fills the board, around where the seed lands. */
    function fitBoard(entry: BoardEntry): void {
        const { clientWidth: width, clientHeight: height } = entry.slot;
        if (!entry.svg || !entry.preview || width === 0 || height === 0) {
            return;
        }
        entry.window ??= createBoardWindow(entry.preview);
        const limit = entry.tiling.geometry === focusedGeometry ? HERO_CELLS : GALLERY_CELLS;
        const frame = entry.window.frame(
            width,
            height,
            Math.min(limit, (width * height) / CELL_PX ** 2),
        );
        entry.svg.setAttribute("viewBox", `${frame.x} ${frame.y} ${frame.width} ${frame.height}`);
        entry.svg.setAttribute("stroke-width", String((LINE_PX * frame.width) / width));
        entry.shown = new Set(
            entry.preview.cells
                .filter(
                    ({ center }) =>
                        Math.abs(center.x - frame.x - frame.width / 2) < frame.width / 2 &&
                        Math.abs(center.y - frame.y - frame.height / 2) < frame.height / 2,
                )
                .map(({ id }) => id),
        );
    }

    /** Whether no live cell is inside the board's window. */
    function isBlank({ tiling, shown }: BoardEntry, index: number): boolean {
        return (
            shown !== undefined &&
            !Object.keys(painting.cellsAt(tiling, index)).some((id) => shown.has(id))
        );
    }

    /** Nothing more to watch: the board repeats itself, or its pattern has left the window. */
    function isDone(entry: BoardEntry, index: number): boolean {
        return painting.isSettled(entry.tiling.geometry, index) || isBlank(entry, index);
    }

    /** Pick the column count whose boards come out largest and least stretched. */
    function arrangeGallery(): void {
        const { clientWidth: width, clientHeight: height } = boardsArea;
        const count = boards.length;
        let best = Math.min(2, Math.max(1, count));
        let bestScore = 0;
        for (let columns = 1; columns <= count; columns += 1) {
            const boardWidth = width / columns;
            const boardHeight = height / Math.ceil(count / columns);
            const usable =
                Math.min(boardWidth, boardHeight * 1.25) * Math.min(boardHeight, boardWidth * 1.25);
            const score = count % columns === 0 ? usable : usable * 0.86;
            if (score > bestScore) {
                bestScore = score;
                best = columns;
            }
        }
        boardsArea.style.setProperty("--wall-columns", String(best));
        boardsArea.style.setProperty("--wall-others", String(Math.max(1, count - 1)));
        boardsArea.classList.toggle("is-wide", width > height);
        // A finger draws, unless the boards need it to scroll.
        boardsArea.classList.toggle("is-scrolling", boardsArea.scrollHeight > height + 1);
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
        if (boards.length === 0 || boards.length !== filmstrip.tilings.length) {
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

    function renderBoard(entry: BoardEntry, index: number): void {
        const painted = painting.paintings().has(entry.tiling.geometry);
        entry.cell.classList.toggle("is-painted", painted);
        entry.paintedChip.hidden = !painted;
        if (entry.error) {
            entry.slot.textContent = entry.error.includes("limit") ? "too large" : "unavailable";
            entry.countLabel.textContent = "";
            return;
        }
        const preview = entry.preview;
        if (!preview) {
            entry.slot.textContent = "…";
            return;
        }
        const cellsById = painting.cellsAt(entry.tiling, index);
        const label = `${boardName(entry.tiling)} generation ${index}`;
        if (!entry.svg) {
            entry.svg = buildBoardThumbnailSvg(preview, cellsById, {
                size: thumbSize,
                liveColor: getLiveColor(),
                label,
            });
            entry.slot.replaceChildren(entry.svg);
            fitBoard(entry);
        } else {
            updateBoardThumbnailSvg(entry.svg, cellsById, {
                liveColor: getLiveColor(),
                label,
            });
            if (entry.svg.parentElement !== entry.slot) {
                entry.slot.replaceChildren(entry.svg);
            }
        }
        const liveCells = Object.keys(cellsById).length;
        entry.countLabel.textContent =
            index > 0 && liveCells === 0 ? "extinct" : `${liveCells} live`;
    }

    function renderAllBoards(index: number): void {
        for (const entry of boards) {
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

    function cellIdAt(slot: HTMLElement, target: Element | null): string | null {
        const cell = target?.closest("[data-cell-id]") ?? null;
        return cell && slot.contains(cell) ? cell.getAttribute("data-cell-id") : null;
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
            if (event.button !== 0 || strokePointer || (focusedGeometry !== null && !isHero)) {
                return;
            }
            const cellId = cellIdAt(slot, event.target instanceof Element ? event.target : null);
            if (
                cellId === null ||
                !painting.beginStroke(geometry, player.index, cellId, { toggle: !isHero })
            ) {
                return;
            }
            strokePointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
            slot.setPointerCapture?.(event.pointerId);
            player.hold(true);
            renderBoard(entry, player.index);
        });
        slot.addEventListener("pointermove", (event) => {
            if (strokePointer?.id !== event.pointerId) {
                return;
            }
            const { x, y } = strokePointer;
            const dx = event.clientX - x;
            const dy = event.clientY - y;
            const samples = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STROKE_SAMPLE_PX));
            for (let sample = 1; sample <= samples; sample += 1) {
                const along = sample / samples;
                const cellId = cellIdAt(
                    slot,
                    document.elementFromPoint(x + dx * along, y + dy * along),
                );
                if (cellId !== null) {
                    painting.extendStroke(cellId);
                }
            }
            strokePointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
            renderBoard(entry, player.index);
        });
        const finish = (event: PointerEvent, commit: boolean): void => {
            if (strokePointer?.id === event.pointerId) {
                finishStroke(commit);
            }
        };
        slot.addEventListener("pointerup", (event) => finish(event, true));
        // The browser took the gesture over, as when a finger scrolls the wall.
        slot.addEventListener("pointercancel", (event) => finish(event, false));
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
        root.classList.remove("compare-filmstrip--speaker");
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
            const query = search.value.trim().toLowerCase();
            list.replaceChildren();
            for (const option of options.tilingOptions ?? []) {
                if (
                    query &&
                    !`${option.label} ${option.value} ${option.group}`.toLowerCase().includes(query)
                )
                    continue;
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
                const isAtCapacity = adding && options.canAddBoard?.() === false;
                const unavailableReason =
                    disabledReason ??
                    (isCurrent
                        ? `${option.label} is the current tiling`
                        : isDuplicate
                          ? `${option.label} is already on the wall`
                          : isIncompatible
                            ? `${option.label} is incompatible with the selected rule`
                            : isAtCapacity
                              ? (options.addBoardDisabledReason?.() ??
                                "The wall is at its tiling limit")
                              : null);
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
        const hasCapacity = disabledReason === null && options.canAddBoard?.() !== false;
        const hasAvailableTiling =
            hasCapacity &&
            (options.tilingOptions ?? []).some(
                (option) =>
                    !boards.some((board) => board.tiling.geometry === option.value) &&
                    options.isTilingAvailable?.(option.value) !== false,
            );
        addButton.disabled = !hasAvailableTiling;
        addButton.title = disabledReason
            ? disabledReason
            : hasAvailableTiling
              ? "Add another tiling to the wall"
              : hasCapacity
                ? "All compatible tilings are already on the wall"
                : (options.addBoardDisabledReason?.() ?? "The wall is at its tiling limit");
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
        const cell = el("div", "compare-filmstrip-board");
        cell.setAttribute("role", "listitem");
        // The caption (name, live count, an expand affordance) stays visible so
        // the wall explains itself at rest, and enlarges the board.
        const expandGlyph = el("span", "compare-filmstrip-expand", "⤢");
        expandGlyph.setAttribute("aria-hidden", "true");
        const caption = element(
            "button",
            { class: "compare-filmstrip-board-chrome", type: "button" },
            [label, countLabel, expandGlyph],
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

    async function ensurePreview(entry: BoardEntry): Promise<void> {
        if (entry.preview && !entry.error) {
            renderBoard(entry, player.index);
            return;
        }
        const spec = entry.tiling.topology_spec;
        try {
            entry.preview = await options.backend.previewTopology({
                geometry: entry.tiling.geometry,
                width: spec.width,
                height: spec.height,
                ...(spec.patch_depth === undefined ? {} : { patch_depth: spec.patch_depth }),
            });
            delete entry.error;
        } catch (error) {
            entry.error = error instanceof Error ? error.message : String(error);
        }
        renderBoard(entry, player.index);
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
        wallActions.querySelector(".compare-filmstrip-add-anchor")?.remove();
        createAddControl();
        const nextPlayer = new FilmstripPlayer({
            isSettled: (index) => boards.every((entry) => isDone(entry, index)),
            isBlank: (index) => boards.every((entry) => isBlank(entry, index)),
            // Starting over would take a painting away after a few seconds.
            canRestart: () => painting.paintings().size === 0,
        });
        player = nextPlayer;
        painting.reset(filmstrip.rule_name, loadOptions?.paintings);
        paintTools.reset();

        unsubscribe = nextPlayer.subscribe(onPlayerIndex);
        transport.attach(nextPlayer);
        // Prime the (still "…") board skeletons before previews load.
        onPlayerIndex(nextPlayer.state);
        applyFocusLayout();

        await Promise.all(boards.map((entry) => ensurePreview(entry)));
        if (revision !== loadRevision || player !== nextPlayer) {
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
