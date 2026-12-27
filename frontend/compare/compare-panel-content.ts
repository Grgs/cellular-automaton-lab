/**
 * The compare panel's content and behaviour, decoupled from any surrounding
 * chrome. `createComparePanelContent` builds the form, seed workspace, tiling
 * picker, run/play actions, the live filmstrip view, and the results — wiring
 * all of it together — and returns an element plus a small lifecycle handle.
 *
 * It deliberately knows nothing about *how* it is presented: the modal in
 * `compare-panel.ts` wraps this in a dialog, and a future workspace route can
 * mount the same element full-page. The host owns showing/hiding, focus, and
 * the close affordance; it drives this content through `activate()` (call when
 * shown), and `handleEscape()` (let an open menu swallow Escape first).
 */

import type {
    AppBootstrapData,
    CellCountRule,
    FilmstripRequest,
    PatternPayload,
    RuleDefinition,
    SeedFilmstripResult,
} from "../types/domain.js";
import type { SimulationBackend } from "../types/backend.js";
import { clearShareFragment, readShareBodyFromHash } from "../share-link.js";
import { element as el, type ElementAttrs } from "./compare-dom.js";
import { createCompareMoreMenu, flashStatus } from "./compare-dock-controls.js";
import { buildFilmstripCellsPattern, PATTERN_FORMAT, PATTERN_VERSION } from "./compare-patterns.js";
import { createCompareBoardActions, boardShareUrl } from "./compare-board-actions.js";
import {
    fitOpenedPattern,
    hasBoardSize,
    openedPattern,
    type OpenedPattern,
} from "./compare-opened-pattern.js";
import {
    buildCompareRunUrl,
    CompareRunLinkDecodeError,
    readCompareRunBodyFromHash,
    type CompareRunConfig,
} from "./compare-run-link.js";
import {
    comparisonTilingOptions,
    type CompareTilingOption as TilingOption,
    defaultComparisonSelection,
    wallTilingPickerOptions,
} from "./compare-tiling-options.js";
import {
    hashForBoard,
    hashForGallery,
    readFocusFromHash,
    resolveShellRoute,
    withoutFocus,
} from "./compare-route.js";
import {
    FEATURED_COMPARE_DEMO_SPEED,
    FEATURED_COMPARE_DEMO_STILL_FRAME,
    SEED_SHAPE_OPTIONS,
} from "./compare-options.js";
import { FEATURED_WALLS, featuredWallFor } from "./compare-featured-walls.js";
import { createWallCaption } from "./compare-wall-caption.js";
import { bindWallPaging, type PageTurn } from "./wall-paging.js";
import { createCompareAtlas } from "./compare-atlas.js";
import type { FilmstripPlayer } from "./filmstrip-player.js";
import { createSeedPad } from "./compare-seed-pad.js";
import { createSeedPreview } from "./compare-seed-preview.js";
import {
    createFilmstripView,
    type FilmstripLoadOptions,
    type FilmstripViewController,
} from "./compare-filmstrip-view.js";
import { createFilmstripTransport } from "./compare-transport.js";
import { runFlags, type BoardEdit } from "./board-timeline.js";
import { readWallSession, writeWallSession, type WallSession } from "./wall-session.js";
import type { WallPaintings } from "./compare-wall-painting.js";
import { createCompareSavedControls } from "./compare-saved-controls.js";
// `?inline` keeps the stylesheet inside this chunk (not an emitted .css asset)
// while letting Vite's CSS minifier strip the comments and whitespace.
import COMPARE_PANEL_STYLES from "./compare-panel.css?inline";
import { LAST_GENERATION } from "./filmstrip-player.js";
import { ruleSupportsTilingFamily } from "../rule-compatibility.js";
import { countCells, stepperFor } from "../standalone/wall-engine.js";
import {
    MIN_WALL_TILINGS,
    wallLimitMessage,
    wallSizeProblem,
    whyTilingDoesNotFit,
} from "./compare-capacity.js";
import {
    createCompareWorkspaceStore,
    inspectedBoard,
    removeWorkspaceBoard,
} from "./compare-workspace-store.js";
import { subscribeSelector } from "./compare-workspace-subscriptions.js";
import { createLatestConfigScheduler } from "./latest-config-scheduler.js";
import { createCompareWorkspaceLayout } from "./compare-workspace-layout.js";
import { createCompareOperationCoordinator } from "./compare-operation-coordinator.js";
import { createCompareConfigTabs } from "./compare-config-tabs.js";
import {
    createCompareHeroToolbelt,
    FAILED_UPDATE_MANAGEMENT_REASON,
} from "./compare-hero-toolbelt.js";
import { createCompareHistoryControls } from "./compare-history-controls.js";
import {
    createCompareRunConfigForm,
    DEFAULT_SEED,
    selectHasValue,
} from "./compare-run-config-form.js";
import { isWireRun, lacksWires } from "./compare-wire-seed.js";
import { createCompareSetupCommit, WAIT_FOR_WALL_UPDATE } from "./compare-setup-status.js";
import { createCompareExplainer, createComparisonHelp } from "./compare-explainer.js";
import {
    MAX_SEED_LENGTH,
    countLiveBits,
    normalizeSeedBits,
    reconstructSeedBits,
    seedFit,
} from "./compare-seed-bits.js";
import {
    isEditableShortcutTarget,
    isInteractiveShortcutTarget,
    isWallButtonTarget,
} from "./compare-shortcut-targets.js";
import { createCompareTilingPicker } from "./compare-tiling-picker.js";
import { createCompareTilingSelection } from "./compare-tiling-selection.js";
import { createCompareFilmstripPresentation } from "./compare-filmstrip-presentation.js";
import type { CompareConfigTab, CompareMenuCommand } from "./compare-menu-command.js";
import {
    createCompareWallSnapshot,
    type CompareWallHistoryOperation,
    type CompareWallSnapshot,
} from "./compare-wall-history.js";

const STYLE_ELEMENT_ID = "compare-panel-styles";

interface RunFilmstripOptions {
    /** Suppress the full-wall loading veil for debounced edits that can refresh in place. */
    quietUpdate?: boolean;
    /** Record this membership change only after its authoritative result installs. */
    historyIntent?: CompareWallHistoryIntent;
    /** Say this once the wall is up, instead of that it is ready. */
    readyMessage?: string;
}

interface CompareWallHistoryIntent {
    readonly operation: CompareWallHistoryOperation;
    readonly label: string;
    readonly before: CompareWallSnapshot;
    readonly epoch: number;
}

interface ScheduledFilmstripRun {
    config: CompareRunConfig;
    playback?: FilmstripLoadOptions;
    runOptions: RunFilmstripOptions;
}

function prefersReducedMotion(): boolean {
    return (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
}

function labeledField(label: string, field: HTMLElement): HTMLLabelElement {
    return el("label", { class: "compare-label" }, [el("span", { textContent: label }), field]);
}

/** A compact icon-over-label button for the dock. */
function dockButton(glyph: string, label: string, attributes: ElementAttrs): HTMLButtonElement {
    const { class: extraClass, ...rest } = attributes;
    return el(
        "button",
        {
            ...rest,
            class: ["compare-dock-icon", extraClass].filter(Boolean).join(" "),
            type: "button",
        },
        [
            el("span", {
                class: "compare-dock-glyph",
                "aria-hidden": "true",
                textContent: glyph,
            }),
            el("span", { class: "compare-dock-label", textContent: label }),
        ],
    );
}

export interface ComparePanelContentOptions {
    backend: SimulationBackend;
    bootstrapData: AppBootstrapData;
    /** The address changed between the whole wall and an enlarged board. */
    onRouteChange?: () => void;
}

export interface ApplyRunOptions {
    /** Leave the address alone, as when it is what named the run. */
    keepAddress?: boolean;
}

export interface OpenPatternOptions {
    /** The pattern is the one in the address, so it stays there. */
    fromAddress?: boolean;
}

export interface ComparePanelContentHandle {
    /** The content root; mount it inside a dialog, a route, or any container. */
    element: HTMLElement;
    /** Call when the content becomes visible: load rules and refresh previews. */
    activate(): void;
    /** Call when the content is hidden so background work can be suspended. */
    deactivate(): void;
    /** Populate the workspace from a decoded run link without running it. */
    applyRunConfig(config: CompareRunConfig, options?: ApplyRunOptions): Promise<void>;
    /** Show a pattern on an enlarged board; resolves to the reason when the wall cannot. */
    openPattern(pattern: OpenedPattern, options?: OpenPatternOptions): Promise<string | null>;
    /** Enlarge the board the address names, or show the whole wall. */
    followAddress(): void;
    /** Apply a config, build the live filmstrip, and start looping playback, or rest mid-run. */
    runFeaturedDemo(config: CompareRunConfig, options?: { paused?: boolean }): Promise<void>;
    /** Apply a default wall config and build the filmstrip, waiting on its seed. */
    runDefaultFilmstrip(config: CompareRunConfig): Promise<void>;
    /** Put back the wall this tab showed before a refresh; false when there is none. */
    restoreSession(): Promise<boolean>;
    /** Show a run-link load problem in the status line (e.g. an unreadable link). */
    reportRunLinkError(message: string): void;
    /** Execute an explicit command from shell chrome without toggling dock controls. */
    executeMenuCommand(command: CompareMenuCommand): void;
    /** Let an open action menu consume Escape; returns true when it did. */
    handleEscape(): boolean;
    /** Close the configuration sheet if it is open; returns true when it did. */
    closeConfigIfOpen(): boolean;
    /** Return from speaker view to the gallery if a board is focused; true when it did. */
    exitFocusIfAny(): boolean;
    /** Handle a playback shortcut (space/arrows) once a filmstrip is live; true if consumed. */
    handlePlaybackKey(event: KeyboardEvent): boolean;
    /** Handle wall membership undo/redo shortcuts; true if consumed. */
    handleHistoryKey(event: KeyboardEvent): boolean;
    dispose(): void;
}

export function ensureComparePanelStyles(): void {
    if (document.getElementById(STYLE_ELEMENT_ID)) {
        return;
    }
    const style = el("style", { id: STYLE_ELEMENT_ID, textContent: COMPARE_PANEL_STYLES });
    document.head.append(style);
}

/** How far the boards move as one wall gives way to the next. */
const WALL_TURN_PX = 36;

export function createComparePanelContent(
    options: ComparePanelContentOptions,
): ComparePanelContentHandle {
    ensureComparePanelStyles();
    const allTilings = comparisonTilingOptions(options.bootstrapData);
    const form = createCompareRunConfigForm();
    /** Empty until the export's index is loaded, when no board can run either. */
    let cellCounts: Readonly<Record<string, CellCountRule>> = {};
    const cellsOf = (geometry: string): number =>
        countCells(cellCounts[geometry], form.gridSize(), form.boardSize(geometry));
    const selection = createCompareTilingSelection(
        defaultComparisonSelection(allTilings),
        (geometry, others) => whyTilingDoesNotFit(geometry, others, cellsOf),
    );
    /** Why the fields and the chosen tilings cannot run; null when they can. */
    const wallProblem = (): string | null =>
        form.wallProblem() ?? wallSizeProblem(selection.geometries(), cellsOf);

    let rules: RuleDefinition[] = [];
    let rulesLoaded = false;
    let disposed = false;

    const { ruleSelect, seedInput, shapeSelect, traversalSelect, gridInput, neighborSelect } = form;
    const { isShapeMode } = form;

    const seedPreview = createSeedPreview({
        backend: options.backend,
        getSeed: form.seed,
        getTraversal: () => traversalSelect.value,
        getGridSize: form.gridSize,
        getBoardSize: form.boardSize,
        getPattern: form.pattern,
        getPreviewHref: ({ cellsById, preview }) =>
            boardShareUrl({
                format: PATTERN_FORMAT,
                version: PATTERN_VERSION,
                topology_spec: preview.topology_spec,
                rule: selectedRuleName(),
                cells_by_id: cellsById,
                ...(neighborSelect.value === "" ? {} : { corner_neighbors: true }),
            }),
        getTilings: () =>
            allTilings
                .filter((tiling) => selection.has(tiling.geometry))
                .map((tiling) => ({ geometry: tiling.geometry, label: tiling.label })),
    });

    const seedPad = createSeedPad({
        getSeed: () => seedInput.value,
        onSeedChange: (formatted) => {
            seedInput.value = formatted;
            applySetupEdit(redrawPreview);
        },
    });
    // The live preview applies to both seed sources: a bit string placed by
    // traversal, or a named shape placed geometrically (Policy A).
    const refreshPreview = (): void => {
        seedPreview.refresh();
    };
    const redrawPreview = (): void => {
        seedPreview.redraw();
    };
    const tilingPicker = createCompareTilingPicker({
        tilings: allTilings,
        selection,
        isCompatible: tilingCompatibleWithSelectedRule,
        onBeforeEdit: () => history.clear(),
        onSelectionChange: () => {
            refreshPreview();
            scheduleWallRerun();
        },
        requestRender: renderTilingChecklist,
        requestSummary: updateSummary,
        showStatus: (message) => {
            statusLine.textContent = message;
        },
    });
    /** A user changed a run field: membership undo no longer applies, and the wall is stale. */
    function applySetupEdit(updatePreview?: () => void): void {
        history.clear();
        updatePreview?.();
        updateSummary();
        scheduleWallRerun();
    }
    seedInput.addEventListener("input", () => {
        seedPad.syncFromSeed();
        applySetupEdit(redrawPreview);
    });
    traversalSelect.addEventListener("change", () => applySetupEdit(refreshPreview));
    neighborSelect.addEventListener("change", () => applySetupEdit(redrawPreview));
    gridInput.addEventListener("change", () => applySetupEdit(refreshPreview));
    gridInput.addEventListener("input", () => applySetupEdit());
    // Copy-link and configure collapse into compact dock icons rather than
    // labelled buttons competing with the transport.
    const copyRunButton = dockButton("⧉", "Share", {
        title: "Copy a link that restores this compare run setup",
        "aria-label": "Copy run link",
    });
    const configButton = dockButton("⚙", "Setup", {
        title: "Configure the run",
        "aria-label": "Configure the run",
    });
    const inspectorButton = dockButton("ⓘ", "Inspector", {
        title: "Inspect the selected board",
        "aria-label": "Inspect selected board",
    });
    // One click from the wall to every tiling, running the wall's rule.
    const tilingsButton = dockButton("⊞", "All tilings", {
        title: "See this run on every tiling, and choose which to compare",
        "aria-label": "All tilings",
        "aria-expanded": "false",
        class: "compare-tilings-open",
    });
    const configSheetCloseButton = el(
        "button",
        {
            class: "compare-close compare-config-sheet-close",
            type: "button",
            title: "Close configuration",
            "aria-label": "Close configuration",
        },
        ["✕"],
    );
    const inspectorCloseButton = el(
        "button",
        {
            class: "compare-close compare-inspector-close",
            type: "button",
            "aria-label": "Close inspector",
        },
        ["✕"],
    );
    const statusLine = el("div", {
        class: "compare-status",
        role: "status",
        "aria-live": "polite",
    });
    const setupCommit = createCompareSetupCommit();
    const addTilingHome = el("div", { class: "compare-dock-add" });
    const retryWallUpdateButton = el("button", {
        class: "compare-mini compare-stale-retry",
        type: "button",
        textContent: "Retry update",
    });
    const staleResultNoticeMessage = el("span", { class: "compare-stale-notice-message" });
    const staleResultNotice = el(
        "div",
        {
            class: "compare-stale-notice",
            role: "alert",
            hidden: true,
        },
        [staleResultNoticeMessage, retryWallUpdateButton],
    );
    // The dock's play button doubles as "Run comparison" before any run is
    // attached, so the transport owns the primary action rather than a separate
    // button sitting beside it.
    const filmstripTransport = createFilmstripTransport({
        onRun: () => void runFilmstrip(),
        onPlayStateChange: (playing) => {
            workspaceStore.update((state) => ({
                ...state,
                playback: { ...state.playback, playing },
            }));
        },
    });
    const tilingLabels = new Map(allTilings.map((tiling) => [tiling.geometry, tiling.label]));
    let filmstripView: FilmstripViewController | null = null;
    const workspaceStore = createCompareWorkspaceStore(currentRunConfig());
    const history = createCompareHistoryControls({
        capture: captureWallSnapshot,
        restore: restoreWallSnapshot,
        onRestoreEnd({ abandoned }): void {
            if (abandoned) {
                filmstripView?.detachPlayer();
            }
            setRunning(false);
        },
    });
    const operationCoordinator = createCompareOperationCoordinator({
        onBusyChange(busy): void {
            if (!busy) {
                setWallLoading(null);
            }
            setRunning(busy);
        },
    });
    const [filmstripArea, loadFilmstrip, showStageHero, setWallLoading] =
        createCompareFilmstripPresentation(createWallView);
    const savedControls = createCompareSavedControls({
        workspaceStore,
        currentRunConfig,
        selectedGeometries: () => selection.geometries(),
        applyRunConfig,
        applyTilingSet(saved): string {
            history.clear();
            const knownGeometries = new Set(allTilings.map((tiling) => tiling.geometry));
            const omitted = selection.replaceAll(
                new Set(saved.geometries.filter((geometry) => knownGeometries.has(geometry))),
            );
            pruneSelectionForSelectedRule({ selectAllIfEmpty: true });
            renderTilingChecklist();
            refreshPreview();
            scheduleWallRerun();
            return omitted > 0
                ? `Loaded tiling set "${saved.name}" with ${selection.size} tilings. ${wallLimitMessage()}`
                : `Loaded tiling set "${saved.name}".`;
        },
        statusElement: statusLine,
    });
    // Store-derived renders driven by selector subscriptions. Handles are torn
    // down in dispose(). Views that also depend on local UI state (the tiling
    // selection Set, config fields) stay imperatively invoked; only the
    // purely store-derived renders live here.
    const storeRenderSubscriptions: Array<() => void> = [];

    function syncWorkspaceConfiguration(config = currentRunConfig()): CompareRunConfig {
        workspaceStore.update((state) => ({
            ...state,
            configuration: config,
            orderedBoards: config.geometries,
        }));
        return config;
    }

    function selectedBoardGeometry(): string | null {
        return inspectedBoard(workspaceStore.getState());
    }

    const workspaceScheduler = createLatestConfigScheduler<ScheduledFilmstripRun>({
        delayMs: 400,
        validate: wallProblem,
        execute: performFilmstrip,
        onInvalid: (message) => {
            statusLine.textContent = message;
            updateSummary();
        },
        onStateChange: ({ status, error }) => {
            workspaceStore.update((state) => ({
                ...state,
                operation: {
                    ...state.operation,
                    status,
                    error: error instanceof Error ? error.message : error ? String(error) : null,
                },
            }));
            // The operation slice drives the summary subscription; no manual
            // updateSummary is needed for the button/status refresh.
        },
    });
    // The enlarged board is mirrored into the hash (`#/lab&focus=<geometry>`) so it
    // is shareable and the browser back button returns to the gallery.
    function mirrorFocusToHash(geometry: string | null): void {
        workspaceStore.update((state) => ({ ...state, focusedBoard: geometry }));
        const current = window.location.hash;
        const next = geometry === null ? hashForGallery(current) : hashForBoard(current, geometry);
        if (next === current) {
            return;
        }
        if (next === "") {
            replaceFocusInHash(null);
        } else {
            window.location.hash = next;
            options.onRouteChange?.();
        }
    }

    function applyFocusFromHash(): void {
        const filmstrip = workspaceStore.getState().results.filmstrip;
        if (!filmstripView || !filmstrip) {
            return;
        }
        const { hash } = window.location;
        let requested = readFocusFromHash(hash);
        const isOnWall = filmstrip.tilings.some((tiling) => tiling.geometry === requested);
        // A Lab address that names no board here still opens one.
        if (!isOnWall && resolveShellRoute(withoutFocus(hash)) === "lab") {
            if (hash.includes("share=")) {
                // The shared board enlarges itself once it is open.
                return;
            }
            requested = selectedBoardGeometry() ?? filmstrip.tilings[0]?.geometry ?? null;
            // In place: going back must not land on an address that enlarges a board again.
            replaceFocusInHash(requested);
        } else if (requested !== null && !isOnWall) {
            // A stale or mistyped deep link. The view treats it as "no focus",
            // but when the wall is already unfocused it never notifies, so the
            // dead slot would sit in the URL claiming a focus that isn't there.
            // Scrub it here so the hash keeps matching what is on screen.
            mirrorFocusToHash(null);
            filmstripView.focus(null);
            return;
        }
        filmstripView.focus(requested);
    }

    function normalizedSeedBits(): string {
        return normalizeSeedBits(seedInput.value);
    }

    function scheduledFilmstripRun(
        playback?: FilmstripLoadOptions,
        runOptions: RunFilmstripOptions = {},
    ): ScheduledFilmstripRun {
        return {
            config: syncWorkspaceConfiguration(),
            runOptions,
            ...(playback === undefined ? {} : { playback }),
        };
    }

    // A single 400ms latest-config-wins queue covers every setup mutation. HTTP work is aborted; Pyodide may finish but cannot install a
    // stale result because the scheduler's signal is checked before rendering.
    function scheduleWallRerun(readyMessage = ""): void {
        workspaceScheduler.schedule(
            scheduledFilmstripRun(undefined, {
                quietUpdate: true,
                ...(readyMessage ? { readyMessage } : {}),
            }),
        );
    }

    function boardLabel(geometry: string): string {
        return tilingLabels.get(geometry) ?? geometry;
    }

    function handlePaintingChange(geometry: string, byHistory: boolean): void {
        const paintings = filmstripView?.paintings();
        const onWall = workspaceStore
            .getState()
            .results.filmstrip?.tilings.some((tiling) => tiling.geometry === geometry);
        history.notePainting(byHistory);
        workspaceStore.update((state) => ({
            ...state,
            paintedBoards: [...(paintings?.keys() ?? [])],
            paintRevision: state.paintRevision + 1,
        }));
        if (onWall) {
            statusLine.textContent = paintings?.has(geometry)
                ? `${boardLabel(geometry)} is on its own. Rejoin it, or apply it to all.`
                : `${boardLabel(geometry)} is back on the shared run.`;
        }
    }

    /** Restart every board from one board's current cells, states included. */
    function applyBoardToAll(geometry: string): void {
        const { results, playback } = workspaceStore.getState();
        const tiling = results.filmstrip?.tilings.find((entry) => entry.geometry === geometry);
        const before = captureWallSnapshot();
        if (!filmstripView || !tiling?.seed_order?.length || !before) {
            statusLine.textContent = "This board cannot set the shared seed.";
            return;
        }
        const cells = filmstripView.cellsAt(geometry, filmstripView.currentFrameIndex());
        const seed = reconstructSeedBits(tiling.seed_order, cells);
        if (Object.keys(cells).length > 0 && countLiveBits(seed) === 0) {
            statusLine.textContent = "This pattern has left its board, so there is none to share.";
            return;
        }
        if (seed.length > MAX_SEED_LENGTH) {
            statusLine.textContent =
                "This pattern reaches too far out to share with the other boards.";
            return;
        }
        const leftShapeMode = isShapeMode();
        if (leftShapeMode) {
            shapeSelect.value = "";
            syncShapeMode();
        }
        seedInput.value = seed;
        seedPad.syncFromSeed();
        if (leftShapeMode) {
            // Setting a select from code fires no "change" event, and the cached
            // previews of a named shape carry no order to place a seed string by.
            refreshPreview();
        } else {
            redrawPreview();
        }
        updateSummary();
        void runFilmstrip(
            { autoplay: playback.playing },
            {
                historyIntent: {
                    operation: "apply",
                    label: `Apply ${boardLabel(geometry)} to all`,
                    before,
                    epoch: history.epoch(),
                },
            },
        );
    }

    // Inspector removal drops the selected tiling instantly. If setup work is
    // already queued, replace that pending run with the same latest settings
    // applied to the survivor set.
    function removeBoardFromWall(geometry: string): void {
        if (!selection.has(geometry)) {
            return;
        }
        // The floor of one board is enforced against the pending selection, not the
        // displayed strip. Removal is local and instant now, so a rapid burst of
        // clicks simply stops at the floor -- there is no debounced rebuild to
        // outrun (the earlier race that collapsed the wall to the empty hero).
        const displayedBoardCount =
            workspaceStore.getState().results.filmstrip?.tilings.length ?? selection.size;
        if (selection.size <= MIN_WALL_TILINGS || displayedBoardCount <= MIN_WALL_TILINGS) {
            statusLine.textContent = "Keep at least one tiling on the wall.";
            return;
        }
        const beforeRemoval = workspaceStore.getState();
        const before = captureWallSnapshot();
        if (!before) {
            return;
        }
        const tiling = beforeRemoval.results.filmstrip?.tilings.find(
            (entry) => entry.geometry === geometry,
        );
        const rebuildPending =
            beforeRemoval.operation.status === "pending" ||
            (beforeRemoval.operation.status === "updating" && !beforeRemoval.operation.executing);
        selection.remove(geometry);
        const nextConfig = currentRunConfig();
        // Drop the board from every canonical workspace representation in one
        // immutable transition. Every survivor's current frames are already on
        // the client, so an otherwise-idle wall remains up to date with no
        // server rebuild.
        workspaceStore.update((state) =>
            removeWorkspaceBoard(state, {
                geometry,
                configuration: nextConfig,
                filmstripKey: runConfigKey(nextConfig),
            }),
        );
        filmstripView?.removeBoard(geometry);
        statusLine.textContent = `Removed ${tiling?.label || geometry}. ${filmstripReadyStatus(
            workspaceStore.getState().playback.playing,
        )}`;
        renderTilingChecklist();
        refreshPreview();
        updateSummary();
        const after = captureWallSnapshot();
        if (after && !rebuildPending) {
            history.record({
                operation: "remove",
                label: `Remove ${tiling?.label || geometry}`,
                before,
                after,
            });
        }

        if (rebuildPending) {
            scheduleWallRerun();
        }
    }

    function openReplacePickerForSelectedBoard(): void {
        const geometry = selectedBoardGeometry();
        const pickerAnchor = toolbelt.element.parentElement ?? inspectorBody;
        if (!geometry || !filmstripView?.openReplacePicker(geometry, pickerAnchor)) {
            statusLine.textContent = "Select a tiling before replacing it.";
        }
    }

    function removeSelectedBoard(): void {
        const geometry = selectedBoardGeometry();
        if (!geometry) {
            statusLine.textContent = "Select a tiling before removing it.";
            return;
        }
        const restoreActionFocus = document.activeElement === toolbelt.removeButton;
        removeBoardFromWall(geometry);
        if (restoreActionFocus && !toolbelt.removeButton.disabled) {
            toolbelt.removeButton.focus({ preventScroll: true });
        }
    }

    function replaceBoardOnWall(previousGeometry: string, nextGeometry: string): void {
        if (previousGeometry === nextGeometry || !selection.has(previousGeometry)) {
            return;
        }
        const next = allTilings.find((tiling) => tiling.geometry === nextGeometry);
        if (!next || selection.has(nextGeometry) || !tilingCompatibleWithSelectedRule(next)) {
            return;
        }
        const doesNotFit = selection.whyDoesNotFit(nextGeometry, previousGeometry);
        if (doesNotFit) {
            statusLine.textContent = doesNotFit;
            return;
        }
        const before = captureWallSnapshot();
        if (!before) {
            return;
        }
        selection.swap(previousGeometry, nextGeometry);
        const wasFocused = workspaceStore.getState().focusedBoard === previousGeometry;
        workspaceStore.update((state) => ({
            ...state,
            orderedBoards: selection.geometries(),
            selectedBoard:
                state.selectedBoard === previousGeometry ? nextGeometry : state.selectedBoard,
            focusedBoard: wasFocused ? nextGeometry : state.focusedBoard,
        }));
        if (wasFocused) {
            // The replacement is not on the currently rendered wall yet.
            // Update the route without firing hashchange against that stale
            // wall; the authoritative result will apply this focus once the
            // replacement board is installed.
            replaceFocusInHash(nextGeometry);
        }
        statusLine.textContent = `Replaced a board with ${next.label} — updating the wall…`;
        renderTilingChecklist();
        refreshPreview();
        const previousLabel =
            allTilings.find((tiling) => tiling.geometry === previousGeometry)?.label ??
            previousGeometry;
        void runFilmstrip(undefined, {
            historyIntent: {
                operation: "replace",
                label: `Replace ${previousLabel} with ${next.label}`,
                before,
                epoch: history.epoch(),
            },
        });
    }

    function addBoardToWall(geometry: string): void {
        if (selection.has(geometry)) {
            return;
        }
        const tiling = allTilings.find((option) => option.geometry === geometry);
        if (!tiling || !tilingCompatibleWithSelectedRule(tiling)) {
            return;
        }
        const doesNotFit = selection.whyDoesNotFit(geometry);
        if (doesNotFit) {
            statusLine.textContent = doesNotFit;
            filmstripView?.refreshAddControl();
            return;
        }
        const before = captureWallSnapshot();
        if (!before) {
            return;
        }
        selection.add(geometry);
        statusLine.textContent = `Added ${tiling.label} — updating the wall…`;
        renderTilingChecklist();
        refreshPreview();
        void runFilmstrip(undefined, {
            historyIntent: {
                operation: "add",
                label: `Add ${tiling.label}`,
                before,
                epoch: history.epoch(),
            },
        });
    }

    function handleFocusChanged(geometry: string | null): void {
        mirrorFocusToHash(geometry);
        if (geometry !== null) {
            workspaceStore.update((state) => ({ ...state, selectedBoard: geometry }));
        }
        offerRules();
        stageMain.classList.toggle("is-speaker", geometry !== null);
        // Focus/selection changes publish to the store, which refreshes the
        // summary through its subscription.
    }

    function configurationForCurrentFilmstrip(): CompareRunConfig {
        const state = workspaceStore.getState();
        const key = state.results.filmstripKey;
        if (key) {
            try {
                const parsed = JSON.parse(key) as CompareRunConfig;
                if (Array.isArray(parsed.geometries)) {
                    return parsed;
                }
            } catch {
                // Fall back to the store slice for pre-key or malformed legacy state.
            }
        }
        return {
            ...state.configuration,
            geometries: [...state.orderedBoards],
        };
    }

    function captureWallSnapshot(): CompareWallSnapshot | null {
        const state = workspaceStore.getState();
        if (!state.results.filmstrip || !state.results.filmstripKey) {
            return null;
        }
        return createCompareWallSnapshot({
            configuration: configurationForCurrentFilmstrip(),
            orderedBoards: state.results.filmstrip.tilings.map((tiling) => tiling.geometry),
            filmstrip: state.results.filmstrip,
            resultKey: state.results.filmstripKey,
            selectedBoard: state.selectedBoard,
            focusedBoard: state.focusedBoard,
            frameIndex: state.playback.frameIndex,
            playing: state.playback.playing,
            ...(filmstripView?.drawings() ?? { paintings: new Map(), undoable: [], redoable: [] }),
        });
    }

    /** Whether two run keys differ at most in their tilings, and, if ignored, in the rule and neighbors. */
    function isSameRun(
        leftKey: string | null,
        rightKey: string,
        { ignoreRule = false } = {},
    ): boolean {
        if (leftKey === null) {
            return false;
        }
        const [left, right] = [leftKey, rightKey].map((key) => JSON.parse(key) as CompareRunConfig);
        const shared = (config?: CompareRunConfig): string => {
            // Named fields go last, so that both runs list theirs in one order.
            const { board_sizes, corner_neighbors, ...rest } = config ?? {};
            return JSON.stringify({
                ...rest,
                geometries: [],
                ...(ignoreRule ? { rule: "" } : { corner_neighbors }),
                // The sizes of the boards that both runs have.
                board_sizes: left?.geometries
                    .filter((geometry) => right?.geometries.includes(geometry))
                    .map((geometry) => board_sizes?.[geometry] ?? null),
            });
        };
        return shared(left) === shared(right);
    }

    function showRunConfig(config: CompareRunConfig): void {
        form.write(config);
        seedPad.syncFromSeed();
        syncShapeMode();
    }

    function replaceFocusInHash(geometry: string | null, { keepShare = true } = {}): void {
        const { hash: current, pathname, search } = window.location;
        const hash = keepShare ? current : clearShareFragment(current);
        const next = geometry === null ? hashForGallery(hash) : hashForBoard(hash, geometry);
        window.history.replaceState(null, "", `${pathname}${search}${next}`);
        options.onRouteChange?.();
    }

    async function restoreWallSnapshot(
        snapshot: CompareWallSnapshot,
        isCurrent: () => boolean,
    ): Promise<boolean> {
        workspaceScheduler.cancel();
        operationCoordinator.invalidate();
        filmstripView?.closeTilingPicker();
        if (!atlas.isOpen()) {
            filmstripTransport.pause();
        }
        clearFailedWallUpdate();
        setRunning(true);
        statusLine.textContent = "Restoring wall history…";

        offerRules(snapshot.configuration.rule);
        showRunConfig(snapshot.configuration);
        selection.restore(snapshot.configuration.geometries);
        workspaceStore.update((state) => ({
            ...state,
            configuration: snapshot.configuration,
            orderedBoards: snapshot.orderedBoards,
            selectedBoard: snapshot.selectedBoard,
            focusedBoard: snapshot.focusedBoard,
            results: {
                filmstrip: snapshot.filmstrip,
                filmstripKey: snapshot.resultKey,
            },
            playback: {
                frameIndex: snapshot.frameIndex,
                playing: snapshot.playing,
            },
            paintedBoards: [...snapshot.paintings.keys()],
            paintRevision: state.paintRevision + 1,
            operation: {
                status: "idle",
                error: null,
                executing: true,
                wallUpdateFailed: false,
            },
        }));
        replaceFocusInHash(snapshot.focusedBoard);
        renderTilingChecklist();
        refreshPreview();
        showStageHero(false);

        await loadFilmstrip(snapshot.filmstrip, {
            initialFrame: snapshot.frameIndex,
            autoplay: snapshot.playing,
            carried: snapshot,
        });
        if (disposed || !isCurrent()) {
            return false;
        }
        filmstripView?.setSelectedBoard(snapshot.selectedBoard);
        filmstripView?.focus(snapshot.focusedBoard);
        stageMain.classList.toggle("is-speaker", snapshot.focusedBoard !== null);
        updateSummary();
        statusLine.textContent = filmstripReadyStatus(snapshot.playing);
        return true;
    }

    /** The inspected or enlarged board as a pattern, at the generation on screen. */
    function boardPattern(): PatternPayload | null {
        const geometry = selectedBoardGeometry();
        const filmstrip = workspaceStore.getState().results.filmstrip;
        const tiling = filmstrip?.tilings.find((candidate) => candidate.geometry === geometry);
        return filmstripView && filmstrip && tiling
            ? buildFilmstripCellsPattern(
                  filmstrip,
                  tiling,
                  filmstripView.cellsAt(tiling.geometry, filmstripView.currentFrameIndex()),
                  filmstripView.runAt(tiling.geometry, filmstripView.currentFrameIndex()),
              )
            : null;
    }

    let openRevision = 0;

    /**
     * Enlarge a board showing this pattern. A wall that already has such a board
     * keeps its others; any other wall gives way to this board alone, undoably.
     * Resolves to the reason when it cannot, or null, also when something newer took over.
     */
    async function openPattern(
        pattern: OpenedPattern,
        { fromAddress = false }: OpenPatternOptions = {},
    ): Promise<string | null> {
        atlas.close();
        const revision = ++openRevision;
        const { tiling_family, adjacency_mode } = pattern.topologySpec;
        const fail = (message: string): string => {
            statusLine.textContent = `Error: ${message}`;
            return message;
        };
        await ensureRules();
        const rule = ruleByName(pattern.rule);
        const family = allTilings.filter((tiling) => tiling.tilingFamily === tiling_family);
        const tiling =
            family.find(({ adjacencyMode }) => adjacencyMode === adjacency_mode) ?? family[0];
        if (!tiling) {
            return fail(`There is no "${tiling_family}" tiling to show this pattern on.`);
        }
        if (!rule) {
            return fail(`The wall cannot run this pattern's rule, "${pattern.rule}".`);
        }
        const ruleLabel = rule.display_name ?? rule.name;
        if (!tilingCompatibleWithRule(rule, tiling)) {
            return fail(`${ruleLabel} does not run on ${tiling.label}.`);
        }
        statusLine.textContent = "Opening the pattern…";
        let fitted;
        try {
            fitted = await fitOpenedPattern(
                options.backend,
                tiling.geometry,
                pattern,
                (rule.states ?? []).map(({ value }) => value),
            );
        } catch (error) {
            return fail(error instanceof Error ? error.message : String(error));
        }
        if (disposed || revision !== openRevision) {
            return null;
        }

        const { geometry, label } = tiling;
        const { size, cells, seed, run } = fitted;
        const showCells = (): void => {
            // Some of its cells may lie off the board.
            if (run === "endless") {
                filmstripView?.openEndless();
            }
            filmstripView?.revealCells(geometry, cells);
        };
        const readyMessage = [
            `Opened a pattern on ${label}.`,
            ...(fitted.isCropped ? ["Its board is too large to show whole."] : []),
            ...(fitted.missing > 0
                ? [`${fitted.missing} of its cells are not on this tiling.`]
                : []),
        ].join(" ");
        const { filmstrip } = workspaceStore.getState().results;
        const shown = filmstrip?.tilings.find((entry) => entry.geometry === geometry);
        if (
            filmstripView &&
            shown &&
            isFilmstripCurrent() &&
            filmstrip?.rule_name === rule.name &&
            filmstrip.corner_neighbors === pattern.cornerNeighbors &&
            hasBoardSize(shown.topology_spec, size)
        ) {
            filmstripTransport.pause();
            filmstripView.seek(0);
            filmstripView.drawBoard(geometry, 0, cells, run);
            replaceFocusInHash(geometry, { keepShare: fromAddress });
            filmstripView.focus(geometry);
            showCells();
            statusLine.textContent = readyMessage;
            return null;
        }

        const before = captureWallSnapshot();
        offerRules(rule.name);
        showRunConfig({
            seed,
            rule: rule.name,
            traversal: "bfs",
            grid_size: form.gridSize(),
            geometries: [geometry],
            board_sizes: { [geometry]: size },
            ...(pattern.cornerNeighbors ? { corner_neighbors: true } : {}),
        });
        selection.replaceAll([geometry]);
        renderTilingChecklist();
        refreshPreview();
        // An import is not the shared board the address may still name.
        replaceFocusInHash(geometry, { keepShare: fromAddress });
        const key = runConfigKey(currentRunConfig());
        // Its seed puts the same cells there, but runs them with the board's rim.
        const drawings = new Map([
            [geometry, [{ generation: 0, cells, ...runFlags(run) }]],
        ] as const);
        await runFilmstrip(run === "board" ? undefined : { drawings }, {
            readyMessage,
            ...(before
                ? {
                      historyIntent: {
                          operation: "open",
                          label: `Open a pattern on ${label}`,
                          before,
                          epoch: history.epoch(),
                      },
                  }
                : {}),
        });
        if (disposed || revision !== openRevision) {
            return null;
        }
        const { results, focusedBoard, operation } = workspaceStore.getState();
        if (results.filmstripKey !== key) {
            replaceFocusInHash(focusedBoard);
            return operation.error ?? "The board could not be built.";
        }
        showCells();
        return null;
    }

    function filmstripReadyStatus(playing: boolean): string {
        const count = workspaceStore.getState().results.filmstrip?.tilings.length ?? 0;
        const boards = `${count} tiling${count === 1 ? "" : "s"}`;
        return playing
            ? `Playing ${boards}${count === 1 ? "" : " in lockstep"}.`
            : `Filmstrip ready — ${boards}. Press play.`;
    }

    /** What the boards and the play button already show. */
    function isReadyStatus(message: string): boolean {
        return message.startsWith("Filmstrip ready — ") || message.startsWith("Playing ");
    }

    /** Names the boards too small for an applied pattern; null when it fits them all. */
    function appliedPatternStatus(seed: string, filmstrip: SeedFilmstripResult): string | null {
        const boardsWhere = (fit: "part" | "none"): string =>
            filmstrip.tilings
                .filter((tiling) => seedFit(seed, tiling.cell_count) === fit)
                .map((tiling) => boardLabel(tiling.geometry))
                .join(", ");
        const empty = boardsWhere("none");
        const partial = boardsWhere("part");
        const sentences = [
            empty && `Too small to show this pattern: ${empty}.`,
            partial && `Room for only part of this pattern: ${partial}.`,
        ];
        return sentences.filter(Boolean).join(" ") || null;
    }

    const seedPadBlock = el("div", { class: "compare-seedpad-block" }, [
        el("div", {
            class: "compare-seedpad-title",
            textContent: "Draw the seed",
        }),
        seedPad.element,
        el("details", { class: "compare-seedbits" }, [
            el("summary", { class: "compare-seedbits-summary", textContent: "Bit string" }),
            labeledField("Seed bits", seedInput),
        ]),
    ]);

    // The placement preview applies to both seed sources, so it lives outside the
    // bit-pad block (which is hidden in shape mode).
    const seedPreviewBlock = el("div", { class: "compare-seedpreview-block" }, [
        el("div", {
            class: "compare-seedpad-title",
            textContent: "Seed lands like this on:",
        }),
        seedPreview.element,
    ]);
    const seedWorkspace = el("div", { class: "compare-seed-workspace" }, [
        seedPadBlock,
        seedPreviewBlock,
    ]);

    const boardActions = createCompareBoardActions({
        getPattern: boardPattern,
        onOpen: (pattern) => openPattern(openedPattern(pattern)),
        report: (message) => {
            statusLine.textContent = message;
        },
    });
    const toolbelt = createCompareHeroToolbelt({
        patternMenu: boardActions.element,
        onBack: () => filmstripView?.focus(null),
        onEnlarge: () => {
            atlas.close();
            filmstripView?.focus(selectedBoardGeometry());
        },
        onReplace: openReplacePickerForSelectedBoard,
        onRemove: removeSelectedBoard,
    });

    const stageMain = el("div", { class: "compare-stage-main" }, [
        staleResultNotice,
        filmstripArea,
    ]);
    const explainer = createCompareExplainer({ tilings: allTilings });
    const stageFrame = el("div", { class: "compare-stage-frame" }, [
        el("div", { class: "compare-stage-body" }, [stageMain]),
    ]);

    // Switching seed source toggles the bit pad/preview and refreshes accordingly.
    shapeSelect.addEventListener("change", () => {
        history.clear();
        // Named-shape run configs legitimately carry an empty bit seed. When
        // the user returns to Bits, restore an editable seed before the next
        // request drops the pattern field; otherwise both seed sources are
        // absent and server/standalone validation rejects the rebuild.
        if (!isShapeMode() && normalizedSeedBits().length === 0) {
            seedInput.value = DEFAULT_SEED;
            seedPad.syncFromSeed();
        }
        syncShapeMode();
        seedPreview.refresh();
        updateSummary();
        scheduleWallRerun();
        if (!isShapeMode()) {
            seedPad.syncFromSeed();
            openConfigSheet("setup");
        }
    });

    // Setup tabs coordinate the persistent desktop sidebars and the exclusive
    // narrow-screen drawers without recreating their interactive content. Rule
    // and Seed are edited in the bar only.
    const configTabs = createCompareConfigTabs({
        setup: [
            el("div", { class: "compare-form" }, [
                labeledField("Traversal", traversalSelect),
                labeledField("Grid size", gridInput),
                labeledField("Neighbors", neighborSelect),
            ]),
            seedWorkspace,
        ],
        tilings: [tilingPicker.element],
        help: [createComparisonHelp()],
        saved: [savedControls.element],
    });
    const configSheet = el(
        "aside",
        {
            class: "compare-config-sheet compare-setup-sidebar",
            inert: true,
            "aria-label": "Comparison setup",
        },
        [
            el("div", { class: "compare-config-sheet-header" }, [
                el("div", { class: "compare-config-sheet-title", textContent: "Setup" }),
                configSheetCloseButton,
            ]),
            configTabs.tablist,
            el("div", { class: "compare-config-sheet-body" }, configTabs.panels),
            setupCommit.element,
        ],
    );
    const inspectorBody = el("div", { class: "compare-inspector-body" }, [
        toolbelt.element,
        explainer.element,
    ]);
    const inspector = el(
        "aside",
        {
            class: "compare-inspector",
            inert: true,
            "aria-label": "Selected board inspector",
        },
        [
            el("div", { class: "compare-inspector-header" }, [
                el("strong", { textContent: "Inspector" }),
                inspectorCloseButton,
            ]),
            inspectorBody,
        ],
    );
    /** The wall's own clock, which the playback controls return to from the atlas. */
    let wallPlayer: FilmstripPlayer | null = null;
    /** Play the wall as soon as the rebuild under way is done. */
    let playWallWhenReady = false;
    const atlas = createCompareAtlas({
        backend: options.backend,
        tilings: allTilings,
        getConfig: () => (form.wallProblem() === null ? currentRunConfig() : null),
        describeRun,
        getLiveColor: () => liveColorForRule(selectedRuleName()),
        isCompatible: tilingCompatibleWithSelectedRule,
        isOnWall: (geometry) => selection.has(geometry),
        whyLocked: () =>
            workspaceStore.getState().results.filmstrip ? null : "The wall is still loading",
        whyDoesNotFit: selection.whyDoesNotFit,
        wallLimit: wallLimitMessage,
        onToggle(geometry): void {
            if (selection.has(geometry)) {
                removeBoardFromWall(geometry);
            } else {
                addBoardToWall(geometry);
            }
        },
        onOpenInLab: openInLab,
        onClose(compare): void {
            stageFrame.inert = false;
            tilingsButton.setAttribute("aria-expanded", "false");
            if (wallPlayer) {
                filmstripTransport.attach(wallPlayer);
            } else {
                filmstripTransport.detach();
            }
            if (compare && !prefersReducedMotion()) {
                wallPlayer?.play();
                playWallWhenReady = workspaceStore.getState().operation.status !== "idle";
            }
            tilingsButton.focus({ preventScroll: true });
        },
        prefersStill: prefersReducedMotion,
        onPlayer: (player) => filmstripTransport.attach(player),
    });
    /** Enlarge a tiling from the atlas, once the wall has it. */
    function openInLab(geometry: string, generation: number, replacing?: string): void {
        // The wall runs the same run, and keeps its generation as a board joins.
        wallPlayer?.seek(generation);
        if (replacing !== undefined) {
            replaceBoardOnWall(replacing, geometry);
        } else {
            addBoardToWall(geometry);
        }
        if (!selection.has(geometry)) {
            return;
        }
        atlas.close();
        const { filmstrip } = workspaceStore.getState().results;
        if (filmstrip?.tilings.some((tiling) => tiling.geometry === geometry)) {
            filmstripView?.focus(geometry);
            return;
        }
        // The rebuilt wall enlarges the board its address names. Unlike a new
        // `location.hash`, this does not look for that board on the old wall.
        // It names it already when the board swapped out was the enlarged one.
        const hash = hashForBoard(window.location.hash, geometry);
        if (hash !== window.location.hash) {
            window.history.pushState(null, "", hash);
            options.onRouteChange?.();
        }
    }
    function openAtlas(): void {
        filmstripView?.closeTilingPicker();
        playWallWhenReady = false;
        // The boards keep their place, and their clock, behind it.
        stageFrame.inert = true;
        tilingsButton.setAttribute("aria-expanded", "true");
        atlas.open();
    }
    const boardWall = el("main", { class: "compare-stage compare-board-wall" }, [
        stageFrame,
        atlas.element,
    ]);
    const moreMenu = createCompareMoreMenu([configButton, inspectorButton]);
    const caption = createWallCaption({
        ruleSelect,
        seedSelect: shapeSelect,
        actions: [tilingsButton, addTilingHome, copyRunButton],
        getConfig: currentRunConfig,
        onChooseWall: (config, by) => void turnWallTo(config, by),
        describeOwnWall,
    });
    const showCaption = (): void => caption.show(workspaceStore.getState().configuration);
    storeRenderSubscriptions.push(
        subscribeSelector(workspaceStore, (state) => state.configuration, showCaption),
    );
    showCaption();
    const wallWorkspace = el("div", { class: "compare-wall-workspace" }, [
        caption.element,
        boardWall,
    ]);
    const stopPaging = bindWallPaging({
        area: wallWorkspace,
        swipeArea: caption.element,
        boardsSelector: ".compare-filmstrip-boards",
        ignoreSelector: ".compare-atlas, .compare-board-tiling-picker",
        // The wheel zooms an enlarged board.
        isEnabled: () => !atlas.isOpen() && workspaceStore.getState().focusedBoard === null,
        onTurn(by): void {
            if (workspaceStore.getState().paintedBoards.length > 0) {
                statusLine.textContent =
                    "Scrolling keeps this wall while a board has your drawing. Use ‹ › to leave it.";
                return;
            }
            caption.turn(by);
        },
    });
    const dock = el("div", { class: "compare-dock" }, [
        filmstripTransport.element,
        moreMenu.element,
        statusLine,
        history.element,
    ]);
    const stopFlashingStatus = flashStatus(statusLine, isReadyStatus);
    const workspaceLayout = createCompareWorkspaceLayout({
        setup: configSheet,
        boardWall: wallWorkspace,
        inspector,
        dock,
        setupToggle: configButton,
        inspectorToggle: inspectorButton,
    });
    const root = el("div", { class: "compare-content" }, [workspaceLayout.element]);

    renderTilingChecklist();
    savedControls.refresh();

    // The explainer is purely store-derived: inspected board, the wall result,
    // and the current frame index. Subscribing to exactly that slice means a
    // frame tick refreshes the explainer without touching the summary, and no
    // mutation site has to remember to call updateExplainer.
    const selectExplainerState = (state: ReturnType<typeof workspaceStore.getState>) =>
        [
            inspectedBoard(state),
            state.results.filmstrip,
            state.playback.frameIndex,
            state.paintRevision,
        ] as const;
    const updateExplainer = ([inspectedGeometry, filmstrip, frameIndex]: ReturnType<
        typeof selectExplainerState
    >): void =>
        explainer.update({
            inspectedGeometry,
            filmstrip,
            frameIndex,
            cells:
                (inspectedGeometry && filmstripView?.cellsAt(inspectedGeometry, frameIndex)) || {},
            isEndless:
                inspectedGeometry !== null &&
                filmstripView?.runAt(inspectedGeometry, frameIndex) === "endless",
        });
    storeRenderSubscriptions.push(
        subscribeSelector(workspaceStore, selectExplainerState, updateExplainer),
    );
    updateExplainer(selectExplainerState(workspaceStore.getState()));

    // The summary's store-derived inputs: the operation lifecycle, the wall
    // result and its key, and focus/selection. It deliberately omits playback, so
    // the clock ticking never re-runs the summary. The summary also depends on local UI state (the selection Set, config fields), which
    // still triggers updateSummary imperatively from those event handlers.
    storeRenderSubscriptions.push(
        subscribeSelector(
            workspaceStore,
            (state) =>
                [
                    state.operation.status,
                    state.operation.executing,
                    state.operation.wallUpdateFailed,
                    state.results.filmstrip,
                    state.results.filmstripKey,
                    state.focusedBoard,
                    state.selectedBoard,
                ] as const,
            () => updateSummary(),
        ),
    );

    // Keep the bottom status honest about the clock: when playback toggles
    // (autoplay, or the user), refresh it -- but only while it is already the
    // filmstrip-ready line, so transient messages (errors, "Updating…", "Saved
    // run") are never clobbered.
    storeRenderSubscriptions.push(
        subscribeSelector(
            workspaceStore,
            (state) => state.playback.playing,
            (playing) => {
                const currentStatus = statusLine.textContent ?? "";
                if (isReadyStatus(currentStatus) || currentStatus.startsWith("Removed ")) {
                    statusLine.textContent = filmstripReadyStatus(playing);
                }
            },
        ),
    );

    /** Redraw the checklist for the current rule and selection. */
    function renderTilingChecklist(): void {
        pruneSelectionForSelectedRule();
        tilingPicker.render();
        updateSummary();
    }

    /** Refresh every control whose state depends on the setup, the wall, or the operation. */
    function updateSummary(): void {
        tilingPicker.refreshSummary();
        const { results, operation, focusedBoard } = workspaceStore.getState();
        const { filmstrip } = results;
        const running = operation.executing;
        const problem = wallProblem();
        const setup = setupCommit.showStatus({
            problem,
            selectedCount: selection.size,
            hasWall: filmstrip !== null,
            matchesWall: isFilmstripCurrent(),
            operation,
        });
        ruleSelect.title = selectedRule()?.display_name ?? selectedRuleName();
        // The bar's idle play button shares the same gate as Setup's run button.
        filmstripTransport.setIdleRunEnabled(setup.canRun);
        copyRunButton.disabled = running || selection.size === 0 || problem !== null;
        inspectorButton.disabled = filmstrip === null;
        atlas.refresh();

        const inspected = selectedBoardGeometry();
        filmstripView?.setSelectedBoard(inspected);
        toolbelt.update({
            board:
                inspected === null
                    ? null
                    : {
                          geometry: inspected,
                          label:
                              filmstrip?.tilings.find((tiling) => tiling.geometry === inspected)
                                  ?.label ?? inspected,
                      },
            focused: focusedBoard !== null,
            running,
            updateFailed: operation.wallUpdateFailed,
            boardCount: filmstrip?.tilings.length ?? 0,
        });
    }

    /** A run in words, without its tilings. */
    function describeRun(config: CompareRunConfig): string {
        const { rule, pattern, corner_neighbors } = config;
        const seed = SEED_SHAPE_OPTIONS.find(({ value }) => value !== "" && value === pattern);
        // "The acorn seed", but "the R-pentomino seed".
        const name = isWireRun(config)
            ? "wire"
            : seed?.label.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());
        const counting = corner_neighbors ? ", counting corners," : "";
        return `${ruleByName(rule)?.display_name ?? rule}${counting} from ${name ? `the ${name} seed` : "a seed of your own"}`;
    }

    /** The caption of a wall that is not a featured one. */
    function describeOwnWall(config: CompareRunConfig): string {
        if (lacksWires(config)) {
            return "WireWorld needs wires, and this seed has none. Choose Wire as the seed, or draw some on a board.";
        }
        const count = config.geometries.length;
        return `${describeRun(config)}, on ${count === 1 ? "one tiling" : `${count} tilings`}.`;
    }

    function selectedRuleName(): string {
        return ruleSelect.value || rules.find(runsEverywhere)?.name || "conway";
    }

    function selectedRule(): RuleDefinition | null {
        return rules.find((rule) => rule.name === selectedRuleName()) ?? null;
    }

    function ruleByName(ruleName: string): RuleDefinition | null {
        return rules.find((rule) => rule.name === ruleName) ?? null;
    }

    function liveColorForRule(ruleName: string): (state: number) => string {
        const colorByValue = new Map<number, string>();
        for (const definition of ruleByName(ruleName)?.states ?? []) {
            colorByValue.set(definition.value, definition.color);
        }
        return (state) => colorByValue.get(state) ?? "var(--compare-live, var(--live, #2dd4bf))";
    }

    function tilingCompatibleWithRule(
        rule: RuleDefinition | null | undefined,
        option: TilingOption,
    ): boolean {
        return ruleSupportsTilingFamily(rule, option.tilingFamily);
    }

    function tilingCompatibleWithSelectedRule(option: TilingOption): boolean {
        return tilingCompatibleWithRule(selectedRule(), option);
    }

    function compatibleTilingsForSelectedRule(): TilingOption[] {
        return allTilings.filter((option) => tilingCompatibleWithSelectedRule(option));
    }

    /** Rules that work on every tiling; the others are offered only where they run. */
    function runsEverywhere(rule: RuleDefinition): boolean {
        return rule.supports_all_topologies && rule.compatible_tiling_families === null;
    }

    let offeredRules = "";

    /**
     * Fill the rule list: the rules for every tiling, then those made for the
     * enlarged board's tiling. `named` is a rule about to be chosen from code.
     */
    function offerRules(named = ""): void {
        const chosen = ruleSelect.value;
        const { focusedBoard } = workspaceStore.getState();
        const enlarged = allTilings.find(({ geometry }) => geometry === focusedBoard);
        const general = rules.filter(runsEverywhere);
        const special = rules.filter(
            (rule) =>
                !runsEverywhere(rule) &&
                (rule.name === chosen ||
                    rule.name === named ||
                    (enlarged !== undefined && tilingCompatibleWithRule(rule, enlarged))),
        );
        const offered = [...general, ...special].map(({ name }) => name).join();
        if (offered === offeredRules) {
            return;
        }
        offeredRules = offered;
        const option = (rule: RuleDefinition): HTMLOptionElement =>
            el("option", { value: rule.name, textContent: rule.display_name ?? rule.name });
        ruleSelect.replaceChildren(
            ...general.map(option),
            ...(special.length > 0
                ? [el("optgroup", { label: "Only some tilings" }, special.map(option))]
                : []),
        );
        if (selectHasValue(ruleSelect, chosen)) {
            ruleSelect.value = chosen;
        }
    }

    function pruneSelectionForSelectedRule({ selectAllIfEmpty = false } = {}): void {
        const changed = selection.prune(compatibleTilingsForSelectedRule(), {
            fillIfEmpty: selectAllIfEmpty,
        });
        if (changed) {
            refreshPreview();
        }
    }

    function currentRunConfig(): CompareRunConfig {
        return form.runConfig(selectedRuleName(), selection.geometries());
    }

    function runConfigKey(config: CompareRunConfig): string {
        return JSON.stringify(config);
    }

    function isFilmstripCurrent(): boolean {
        return (
            workspaceStore.getState().results.filmstrip !== null &&
            workspaceStore.getState().results.filmstripKey === runConfigKey(currentRunConfig())
        );
    }

    function compareRunUrl(): string {
        return buildCompareRunUrl(currentRunConfig(), window.location.href);
    }

    async function ensureRules(): Promise<void> {
        if (rulesLoaded) {
            return;
        }
        try {
            const [response, counts] = await Promise.all([
                options.backend.getRules(),
                options.backend.getCellCounts(),
            ]);
            cellCounts = counts;
            // The wall steps its boards in the browser, so the rule must run there.
            rules = response.rules.filter((rule) => stepperFor(rule.name) !== undefined);
        } catch {
            rules = [];
        }
        rulesLoaded = true;
        offerRules();
        if (selectHasValue(ruleSelect, "conway")) {
            ruleSelect.value = "conway";
        }
        ruleSelect.addEventListener("change", changeRule);
        pruneSelectionForSelectedRule({ selectAllIfEmpty: true });
        renderTilingChecklist();
    }

    /** A new rule runs the same boards again, without those it does not run on. */
    function changeRule(): void {
        const before = isSameRun(
            workspaceStore.getState().results.filmstripKey,
            runConfigKey(currentRunConfig()),
            { ignoreRule: true },
        )
            ? captureWallSnapshot()
            : null;
        // A new seed would start the boards again without their drawings.
        form.followRule({ keepSeed: workspaceStore.getState().paintedBoards.length > 0 });
        seedPad.syncFromSeed();
        syncShapeMode();
        const size = selection.size;
        pruneSelectionForSelectedRule({ selectAllIfEmpty: true });
        const ruleLabel = selectedRule()?.display_name ?? selectedRuleName();
        const leaving = size - selection.size;
        if (!before || leaving <= 0) {
            history.clear();
        }
        renderTilingChecklist();
        refreshPreview();
        updateSummary();
        offerRules();
        if (before && leaving > 0) {
            void runFilmstrip(undefined, {
                readyMessage: `${ruleLabel} does not run on ${leaving} of the tilings, so ${leaving === 1 ? "it" : "they"} left the wall.`,
                historyIntent: {
                    operation: "rule",
                    label: `Change the rule to ${ruleLabel}`,
                    before,
                    epoch: history.epoch(),
                },
            });
        } else {
            scheduleWallRerun();
        }
    }

    function setRunning(next: boolean): void {
        workspaceStore.update((state) => ({
            ...state,
            operation: { ...state.operation, executing: next },
        }));
        // Quiet the transport too: a play press accepted mid-rebuild would be
        // wiped when the fresh filmstrip attaches paused at the seed.
        filmstripTransport.setBusy(next);
        filmstripView?.setManagementBusy(next);
        retryWallUpdateButton.disabled = next;
        retryWallUpdateButton.title = next
            ? WAIT_FOR_WALL_UPDATE
            : "Retry the update using the latest setup";
        // The executing flag published above refreshes the summary through its
        // subscription; the browser paints only the settled DOM either way.
        if (!next) {
            renderTilingChecklist();
            savedControls.refresh();
            syncShapeMode();
            window.requestAnimationFrame(() => focusTilingSearchIfOpen());
        }
    }

    function clearFailedWallUpdate(): void {
        workspaceStore.update((state) => ({
            ...state,
            operation: { ...state.operation, wallUpdateFailed: false },
        }));
        staleResultNotice.hidden = true;
        staleResultNoticeMessage.textContent = "";
        filmstripView?.setManagementBlocked(null);
    }

    function reportFailedWallUpdate(message: string): void {
        workspaceStore.update((state) => ({
            ...state,
            operation: { ...state.operation, wallUpdateFailed: true },
        }));
        staleResultNoticeMessage.textContent = `Update failed: ${message}. The wall is still showing the previous result.`;
        staleResultNotice.hidden = false;
        filmstripView?.setManagementBlocked(FAILED_UPDATE_MANAGEMENT_REASON);
    }

    function syncShapeMode(): void {
        const shapeMode = isShapeMode();
        seedWorkspace.classList.toggle("is-shape-mode", shapeMode);
        seedPadBlock.style.display = shapeMode ? "none" : "";
        seedInput.disabled = shapeMode;
    }

    async function applyRunConfig(
        config: CompareRunConfig,
        { keepAddress = false }: ApplyRunOptions = {},
    ): Promise<void> {
        const knownTilings = allTilings.filter(({ geometry }) =>
            config.geometries.includes(geometry),
        );
        if (keepAddress && knownTilings.length === 0) {
            throw new CompareRunLinkDecodeError("This run link names no tiling the wall has.");
        }
        history.clear();
        openRevision += 1;
        // A loaded run replaces the entire wall. Older backend work may still
        // settle, but it no longer owns any visible or busy state.
        operationCoordinator.invalidate();
        clearFailedWallUpdate();
        await ensureRules();
        if (disposed) {
            return;
        }

        const requestedRule = ruleByName(config.rule);
        if (knownTilings.some((tiling) => tilingCompatibleWithRule(requestedRule, tiling))) {
            offerRules(config.rule);
        }
        const requestedRuleAvailable =
            rules.length === 0 || selectHasValue(ruleSelect, config.rule);
        showRunConfig(config);

        const knownGeometries = new Set(knownTilings.map(({ geometry }) => geometry));
        const omitted = selection.replaceAll(
            new Set(config.geometries.filter((geometry) => knownGeometries.has(geometry))),
        );
        renderTilingChecklist();
        refreshPreview();
        showStageHero(true);
        stageMain.classList.remove("is-speaker");
        workspaceStore.update((state) => ({
            ...state,
            results: { ...state.results, filmstrip: null, filmstripKey: null },
        }));
        if (keepAddress) {
            workspaceStore.update((state) => ({ ...state, focusedBoard: null }));
        } else {
            mirrorFocusToHash(null);
        }
        // The loaded config replaces the current wall wholesale: drop its
        // paintings and unbind the shared clock, or the transport keeps playing
        // the old, now-hidden boards instead of offering to run the loaded
        // comparison.
        filmstripView?.clearPaintings();
        filmstripView?.detachPlayer();
        setWallLoading(null);
        updateSummary();
        const configProblem = wallProblem();
        const unknown = new Set(config.geometries).size - knownGeometries.size;
        const notices = [
            ...(!requestedRuleAvailable
                ? [
                      `Rule "${config.rule}" is tiling-specific or unavailable on the wall; using ${selectedRule()?.display_name ?? selectedRuleName()}.`,
                  ]
                : []),
            ...(unknown > 0
                ? [
                      unknown === 1
                          ? "One tiling is not in this version, so it was left out."
                          : `${unknown} tilings are not in this version, so they were left out.`,
                  ]
                : []),
            ...(omitted > 0 ? [wallLimitMessage()] : []),
            ...(configProblem ? [configProblem] : []),
        ];
        statusLine.textContent = `Loaded run link — ${selection.size} tilings ready.${notices.length > 0 ? ` ${notices.join(" ")}` : ""}`;
        // What was changed still matters once the boards are ready.
        scheduleWallRerun(notices.join(" "));
    }

    async function runFeaturedDemo(
        config: CompareRunConfig,
        { paused = false }: { paused?: boolean } = {},
    ): Promise<void> {
        await applyRunConfig(config, { keepAddress: true });
        const wall = featuredWallFor(config);
        await runFilmstrip({
            speedMultiplier: wall?.speed ?? FEATURED_COMPARE_DEMO_SPEED,
            // Paused, or with reduced motion, rest on a lively generation instead.
            ...(paused || prefersReducedMotion()
                ? { initialFrame: FEATURED_COMPARE_DEMO_STILL_FRAME }
                : { autoplay: true }),
        });
    }

    /** The run or board link in the address. */
    function addressLink(): string | null {
        const { hash } = window.location;
        return readCompareRunBodyFromHash(hash) ?? readShareBodyFromHash(hash);
    }

    /** What a refresh should bring back; null when it is what a refresh shows anyway. */
    function currentSession(): WallSession | null {
        const { results, playback } = workspaceStore.getState();
        const shown = configurationForCurrentFilmstrip();
        // A change still on its way to the boards counts, if it can run.
        const isRunnable = selection.size > 0 && wallProblem() === null;
        const config = isRunnable ? currentRunConfig() : shown;
        const isShown = isSameRun(results.filmstripKey, runConfigKey(config));
        const drawings = Object.fromEntries(
            [...((isShown && filmstripView?.paintings()) || [])]
                .filter(([geometry]) => config.geometries.includes(geometry))
                .map(([geometry, timeline]) => [geometry, timeline.edits()]),
        );
        const link = addressLink();
        const ownWall = caption.ownWall();
        const isLandingWall =
            link === null &&
            ownWall === null &&
            featuredWallFor(config) === FEATURED_WALLS[0] &&
            Object.keys(drawings).length === 0;
        return isLandingWall
            ? null
            : {
                  link,
                  config,
                  generation: isShown ? playback.frameIndex : 0,
                  speed: filmstripTransport.speed(),
                  drawings,
                  endless: isShown && filmstripView?.isEndless() ? selectedBoardGeometry() : null,
                  ownWall,
              };
    }

    /** Called as the page goes away, which a phone may announce only by hiding it. */
    function saveSession(): void {
        // Until there are boards, what an earlier page saved is still the latest.
        if (workspaceStore.getState().results.filmstrip) {
            writeWallSession(currentSession());
        }
    }
    function saveSessionIfHidden(): void {
        if (document.visibilityState === "hidden") {
            saveSession();
        }
    }
    window.addEventListener("pagehide", saveSession);
    document.addEventListener("visibilitychange", saveSessionIfHidden);

    async function restoreSession(): Promise<boolean> {
        const session = readWallSession(addressLink());
        if (!session) {
            return false;
        }
        try {
            await applyRunConfig(session.config, { keepAddress: true });
        } catch {
            // None of its tilings are in this version.
            return false;
        }
        caption.keepOwnWall(session.ownWall);
        void runFilmstrip({
            initialFrame: session.generation,
            speedMultiplier: session.speed,
            drawings: new Map(Object.entries(session.drawings)),
        }).then(() => {
            reopenEndless(session.endless);
        });
        return true;
    }

    let wallTurn = 0;
    /** Move the boards out one way and the next wall in behind them. */
    async function turnWallTo(config: CompareRunConfig, by: PageTurn): Promise<void> {
        const turn = ++wallTurn;
        const leftRun = runConfigKey(currentRunConfig());
        if (prefersReducedMotion() || typeof stageFrame.animate !== "function") {
            await runFeaturedDemo(config);
            return;
        }
        const away = (direction: PageTurn): Keyframe => ({
            opacity: 0,
            transform: `translateY(${direction * WALL_TURN_PX}px)`,
        });
        const leaving = stageFrame.animate([{}, away(by === 1 ? -1 : 1)], {
            duration: 130,
            easing: "ease-in",
            fill: "forwards",
        });
        try {
            await leaving.finished;
            // A setting changed in the meantime is the newer wish.
            const isEdited = runConfigKey(currentRunConfig()) !== leftRun;
            if (disposed || isEdited || turn !== wallTurn) {
                return;
            }
            const run = runFeaturedDemo(config);
            // A slow download shows its progress instead of an empty wall.
            await Promise.race([run, new Promise((resolve) => setTimeout(resolve, 300))]);
            if (turn === wallTurn) {
                stageFrame.animate([away(by), {}], { duration: 220, easing: "ease-out" });
            }
            leaving.cancel();
            await run;
        } finally {
            leaving.cancel();
        }
    }

    async function runDefaultFilmstrip(config: CompareRunConfig): Promise<void> {
        await applyRunConfig(config, { keepAddress: true });
        await runFilmstrip();
    }

    function createWallView(): FilmstripViewController {
        const view = createFilmstripView({
            backend: options.backend,
            // While the atlas has the controls, a rebuilt wall waits for its turn.
            transport: {
                ...filmstripTransport,
                attach(player): void {
                    wallPlayer = player;
                    if (!atlas.isOpen()) {
                        filmstripTransport.attach(player);
                    }
                },
                detach(): void {
                    wallPlayer = null;
                    if (!atlas.isOpen()) {
                        filmstripTransport.detach();
                    }
                },
            },
            getLiveColor: () => liveColorForRule(selectedRuleName()),
            addControlHome: addTilingHome,
            onFocusChange: handleFocusChanged,
            getRule: selectedRule,
            onPaintingChange: handlePaintingChange,
            onApplyToAll: applyBoardToAll,
            onFrameChange: (frameIndex) => {
                // Publishing the frame index re-renders the explainer through
                // its subscription; the summary stays put as the clock ticks.
                workspaceStore.update((state) => ({
                    ...state,
                    playback: {
                        ...state.playback,
                        frameIndex,
                    },
                }));
                if (frameIndex === LAST_GENERATION && filmstripView?.paintings().size) {
                    statusLine.textContent = `Stopped at generation ${frameIndex}, the furthest a painted wall runs.`;
                }
            },
            tilingOptions: wallTilingPickerOptions(allTilings),
            onReplaceBoard: replaceBoardOnWall,
            onAddBoard: addBoardToWall,
            whyDoesNotFit: selection.whyDoesNotFit,
            wallLimit: wallLimitMessage,
            isTilingAvailable: (geometry) =>
                Boolean(
                    allTilings.find(
                        (tiling) =>
                            tiling.geometry === geometry &&
                            tilingCompatibleWithSelectedRule(tiling),
                    ),
                ),
        });
        filmstripView = view;
        view.setHeroToolbelt(toolbelt.element);
        const operation = workspaceStore.getState().operation;
        view.setManagementBusy(operation.executing);
        view.setManagementBlocked(
            operation.wallUpdateFailed ? FAILED_UPDATE_MANAGEMENT_REASON : null,
        );
        return view;
    }

    /** What was drawn on the boards whose paintings a new rule cannot carry on. */
    function drawingsForRule(
        { geometries, rule }: CompareRunConfig,
        carried: WallPaintings,
        frameIndex: number,
    ): Map<string, readonly BoardEdit[]> {
        const states = new Set(ruleByName(rule)?.states?.map(({ value }) => value));
        return new Map(
            [...(filmstripView?.paintings().keys() ?? [])]
                .filter((geometry) => geometries.includes(geometry) && !carried.has(geometry))
                .map((geometry) => [
                    geometry,
                    [
                        {
                            generation: 0,
                            cells: Object.fromEntries(
                                Object.entries(
                                    filmstripView?.cellsAt(geometry, frameIndex) ?? {},
                                ).map(([id, state]) => [id, states.has(state) ? state : 1]),
                            ),
                            ...runFlags(filmstripView?.runAt(geometry, frameIndex) ?? "board"),
                        },
                    ],
                ]),
        );
    }

    /** Take this board's edge away again after a load, if it is still the enlarged one. */
    function reopenEndless(geometry: string | null): void {
        const { focusedBoard, playback } = workspaceStore.getState();
        if (geometry !== null && geometry === focusedBoard && filmstripView) {
            filmstripView.openEndless();
            filmstripView.revealCells(
                geometry,
                filmstripView.cellsAt(geometry, playback.frameIndex),
            );
        }
    }

    /** Says so when a rule that needs the board's middle has dropped cells off the board. */
    function lostCellsNote(drawings: ReadonlyMap<string, readonly BoardEdit[]>): string {
        const lost = [...drawings].reduce((total, [geometry, [edit]]) => {
            const kept = Object.keys(filmstripView?.cellsAt(geometry, 0) ?? {}).length;
            return total + Object.keys(edit?.cells ?? {}).length - kept;
        }, 0);
        const cells = lost === 1 ? "1 live cell" : `${lost} live cells`;
        return lost > 0
            ? ` This rule only runs on the board, so ${cells} past its edge ${lost === 1 ? "is" : "are"} gone.`
            : "";
    }

    async function performFilmstrip(
        scheduled: ScheduledFilmstripRun,
        signal: AbortSignal,
    ): Promise<void> {
        if (disposed) {
            return;
        }
        const { config: runConfig, playback, runOptions } = scheduled;
        if (runConfig.geometries.length < MIN_WALL_TILINGS) {
            statusLine.textContent = "Select at least one tiling to run.";
            showStageHero(true);
            setWallLoading(null);
            return;
        }
        const hadFilmstrip = workspaceStore.getState().results.filmstrip !== null;
        const loadingMessage = hadFilmstrip ? "Updating comparison..." : "Building comparison...";
        const showLoadingOverlay = !runOptions.quietUpdate || !hadFilmstrip;
        const ticket = operationCoordinator.begin();
        statusLine.textContent = `${loadingMessage} ${runConfig.geometries.length} tilings…`;
        if (showLoadingOverlay) {
            setWallLoading(loadingMessage);
        }

        const requestKey = runConfigKey(runConfig);
        const request: FilmstripRequest = {
            seed: runConfig.seed,
            rule: runConfig.rule,
            traversal: runConfig.traversal,
            // The wall steps its boards itself; all it needs is where the seed lands.
            frames: 1,
            grid_size: runConfig.grid_size,
            geometries: runConfig.geometries,
            ...(runConfig.pattern === undefined ? {} : { pattern: runConfig.pattern }),
            ...(runConfig.board_sizes === undefined ? {} : { board_sizes: runConfig.board_sizes }),
            ...(runConfig.corner_neighbors ? { corner_neighbors: true } : {}),
        };

        try {
            const result = await options.backend.requestFilmstrip(request, { signal });
            if (signal.aborted || !operationCoordinator.owns(ticket)) {
                return;
            }
            // Variants of one tiling share a name in the result.
            const filmstrip: SeedFilmstripResult = {
                ...result,
                tilings: result.tilings.map((tiling) => ({
                    ...tiling,
                    label: tilingLabels.get(tiling.geometry) ?? tiling.label ?? tiling.geometry,
                })),
            };
            // The same run on other tilings: the boards that stay keep their
            // paintings, and the clock carries on from where it is.
            const { results, playback: clock } = workspaceStore.getState();
            const paintings = new Map(
                isSameRun(results.filmstripKey, requestKey)
                    ? [...(filmstripView?.paintings() ?? [])].filter(([geometry]) =>
                          runConfig.geometries.includes(geometry),
                      )
                    : [],
            );
            const drawings = isSameRun(results.filmstripKey, requestKey, { ignoreRule: true })
                ? drawingsForRule(runConfig, paintings, clock.frameIndex)
                : new Map<string, readonly BoardEdit[]>();
            const isOnlyRuleNew =
                isSameRun(results.filmstripKey, requestKey, { ignoreRule: true }) &&
                !isSameRun(results.filmstripKey, requestKey);
            const endless =
                isOnlyRuleNew && filmstripView?.isEndless()
                    ? workspaceStore.getState().focusedBoard
                    : null;
            const resume: FilmstripLoadOptions = isSameRun(results.filmstripKey, requestKey)
                ? { initialFrame: clock.frameIndex, autoplay: clock.playing }
                : {};
            workspaceStore.update((state) => ({
                ...state,
                paintedBoards: [...paintings.keys()],
                paintRevision: state.paintRevision + 1,
                orderedBoards: filmstrip.tilings.map((tiling) => tiling.geometry),
                // Keep a still-present selection so the inspector holds the
                // board the user last looked at across a rerun, but do not
                // preselect one: an untouched wall has no "focused board", so
                // the inspector stays on its general explainer until a board
                // is chosen.
                selectedBoard: filmstrip.tilings.some(
                    (tiling) => tiling.geometry === state.selectedBoard,
                )
                    ? state.selectedBoard
                    : null,
                results: { ...state.results, filmstrip, filmstripKey: requestKey },
                playback: { frameIndex: 0, playing: false },
            }));
            await loadFilmstrip(filmstrip, {
                ...resume,
                drawings,
                ...(playback ?? {}),
                carried: { paintings },
                ...(hadFilmstrip ? { preserveBoards: true } : {}),
            });
            if (signal.aborted || !operationCoordinator.owns(ticket)) {
                return;
            }
            // Honour a deep-linked focus (e.g. #/compare&focus=square) now that boards exist.
            applyFocusFromHash();
            filmstripView?.setSelectedBoard(selectedBoardGeometry());
            if (!filmstripView?.isEndless()) {
                // New neighbors come with new boards.
                reopenEndless(endless);
            }
            clearFailedWallUpdate();
            if (playWallWhenReady) {
                playWallWhenReady = false;
                wallPlayer?.play();
            }
            const readyStatus =
                runOptions.readyMessage ??
                (runOptions.historyIntent?.operation === "apply"
                    ? appliedPatternStatus(runConfig.seed, filmstrip)
                    : null) ??
                filmstripReadyStatus(workspaceStore.getState().playback.playing);
            statusLine.textContent = `${readyStatus}${lostCellsNote(drawings)}`;
            if (runOptions.historyIntent && runOptions.historyIntent.epoch === history.epoch()) {
                const after = captureWallSnapshot();
                if (after) {
                    history.record({
                        operation: runOptions.historyIntent.operation,
                        label: runOptions.historyIntent.label,
                        before: runOptions.historyIntent.before,
                        after,
                    });
                }
            }
        } catch (error) {
            if (signal.aborted || !operationCoordinator.owns(ticket)) {
                return;
            }
            const message = error instanceof Error ? error.message : String(error);
            statusLine.textContent = `Error: ${message}`;
            if (hadFilmstrip) {
                showStageHero(false);
                reportFailedWallUpdate(message);
            } else {
                clearFailedWallUpdate();
                showStageHero(true);
            }
            throw error;
        } finally {
            operationCoordinator.finish(ticket);
        }
    }

    function runFilmstrip(
        playback?: FilmstripLoadOptions,
        runOptions: RunFilmstripOptions = {},
    ): Promise<void> {
        return workspaceScheduler.runNow(scheduledFilmstripRun(playback, runOptions));
    }

    function copyRunLink(): void {
        const url = compareRunUrl();
        const clipboard = navigator.clipboard;
        if (!clipboard) {
            window.prompt("Copy this run link:", url);
            return;
        }
        void clipboard.writeText(url).then(
            () => {
                statusLine.textContent = "Copied run link.";
            },
            () => window.prompt("Copy this run link:", url),
        );
    }

    // Back/forward (or an external hash edit) re-applies the focused board.
    function followAddress(): void {
        atlas.close();
        applyFocusFromHash();
    }

    // The dock toggles the setup region. On narrow screens Escape closes the
    // active drawer; `inert` keeps every closed region out of the tab order.
    function openConfigSheet(tab: CompareConfigTab = "setup"): void {
        configTabs.activate(tab);
        workspaceLayout.openSetup();
    }
    function closeConfigIfOpen(): boolean {
        return window.innerWidth < 960 && workspaceLayout.closeDrawer();
    }

    // The tilings shortcut lands ready to type: sheet open, Tilings disclosure
    // expanded, search focused.
    function focusTilingSearchIfOpen(): void {
        if (
            configSheet.classList.contains("is-open") &&
            configTabs.isActive("tilings") &&
            !tilingPicker.searchInput.disabled
        ) {
            tilingPicker.searchInput.focus();
            tilingPicker.searchInput.select();
        }
    }

    function openTilingsSheet(): void {
        openConfigSheet("tilings");
        focusTilingSearchIfOpen();
        // Reassert focus after the opening click and sheet layout settle. Some
        // browsers restore focus to the activating dock button at the end of
        // the click sequence, which leaves the visible search box inactive.
        window.requestAnimationFrame(focusTilingSearchIfOpen);
    }

    function executeMenuCommand(command: CompareMenuCommand): void {
        switch (command.type) {
            case "open-config":
                if (command.tab === "tilings") {
                    openTilingsSheet();
                } else {
                    openConfigSheet(command.tab);
                }
                return;
            case "focus-rule":
                closeConfigIfOpen();
                ruleSelect.focus();
                // The menu that asked may take the focus back as it closes.
                window.requestAnimationFrame(() => ruleSelect.focus());
                return;
            case "copy-run-link":
                copyRunLink();
                return;
            case "board":
                void boardActions.run(command.action);
        }
    }

    retryWallUpdateButton.addEventListener("click", () => void workspaceScheduler.retry());
    setupCommit.runButton.addEventListener("click", () => {
        if (isFilmstripCurrent()) {
            statusLine.textContent = "The comparison is already up to date.";
            updateSummary();
            return;
        }
        void runFilmstrip();
    });
    copyRunButton.addEventListener("click", copyRunLink);
    configButton.addEventListener("click", () => {
        if (!workspaceLayout.closeSetup()) {
            openConfigSheet("setup");
        }
    });
    inspectorButton.addEventListener("click", () => {
        if (!workspaceLayout.closeInspector()) {
            workspaceLayout.openInspector();
        }
    });
    tilingsButton.addEventListener("click", () => {
        if (!atlas.close()) {
            openAtlas();
        }
    });
    configSheetCloseButton.addEventListener("click", workspaceLayout.closeSetup);
    inspectorCloseButton.addEventListener("click", workspaceLayout.closeInspector);
    window.addEventListener("hashchange", followAddress);
    const onWallCapacityChange = (): void => {
        renderTilingChecklist();
        filmstripView?.refreshAddControl();
        atlas.refresh();
    };
    window.addEventListener("resize", onWallCapacityChange);

    return {
        element: root,
        activate(): void {
            void ensureRules();
            refreshPreview();
        },
        deactivate(): void {
            filmstripTransport.pause();
        },
        applyRunConfig,
        openPattern,
        followAddress,
        runFeaturedDemo,
        runDefaultFilmstrip,
        restoreSession,
        reportRunLinkError(message: string): void {
            statusLine.textContent = message;
        },
        executeMenuCommand,
        handleEscape(): boolean {
            if (filmstripView?.closeTilingPicker()) {
                return true;
            }
            if (moreMenu.close() || boardActions.closeMenu()) {
                return true;
            }
            return atlas.stepBack();
        },
        closeConfigIfOpen,
        exitFocusIfAny(): boolean {
            if (workspaceStore.getState().focusedBoard !== null && filmstripView) {
                filmstripView.focus(null);
                return true;
            }
            return false;
        },
        handleHistoryKey(event: KeyboardEvent): boolean {
            // Paintings made since the last wall change come first.
            const direction = history.shortcutDirection(event);
            const handled =
                direction === "undo"
                    ? filmstripView?.undoPainting()
                    : direction === "redo" && filmstripView?.redoPainting();
            return handled || history.handleKey(event);
        },
        handlePlaybackKey(event: KeyboardEvent): boolean {
            // Only claim playback keys once a live filmstrip exists, so typing in
            // the config fields (and plain Space) behaves normally until then.
            // Controls and custom keyboard widgets own their focused keystrokes;
            // a component may also have claimed the key before it bubbles here.
            if (
                !workspaceStore.getState().results.filmstrip ||
                event.defaultPrevented ||
                isEditableShortcutTarget(event.target)
            ) {
                return false;
            }
            // A button just pressed keeps the focus, but has no use for letters.
            if (!atlas.isOpen() && filmstripView?.handleToolKey(event)) {
                return true;
            }
            const isFastForward = event.key === "End" && isWallButtonTarget(event.target);
            if (isInteractiveShortcutTarget(event.target) && !isFastForward) {
                return false;
            }
            if (event.key === " " || event.key === "Spacebar") {
                filmstripTransport.toggle();
                return true;
            }
            if (event.key === "ArrowLeft") {
                filmstripTransport.step(-1);
                return true;
            }
            if (event.key === "ArrowRight") {
                filmstripTransport.step(1);
                return true;
            }
            if (event.key === "End") {
                filmstripTransport.fastForward();
                return true;
            }
            return false;
        },
        dispose(): void {
            disposed = true;
            atlas.dispose();
            stopPaging();
            storeRenderSubscriptions.forEach((unsubscribe) => unsubscribe());
            operationCoordinator.dispose();
            workspaceScheduler.dispose();
            workspaceLayout.dispose();
            moreMenu.dispose();
            boardActions.dispose();
            stopFlashingStatus();
            window.removeEventListener("hashchange", followAddress);
            window.removeEventListener("pagehide", saveSession);
            document.removeEventListener("visibilitychange", saveSessionIfHidden);
            window.removeEventListener("resize", onWallCapacityChange);
            seedPad.dispose();
            seedPreview.dispose();
            filmstripView?.dispose();
        },
    };
}
