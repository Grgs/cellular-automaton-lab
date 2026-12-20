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
 * shown), `handleEscape()` (let an open menu swallow Escape first), and
 * `onRequestClose` (the content asks to be dismissed, e.g. after open-in-place).
 */

import type {
    AppBootstrapData,
    CompareRequest,
    FilmstripRequest,
    PatternPayload,
    RuleDefinition,
    SeedComparisonResult,
} from "../types/domain.js";
import type { SimulationBackend } from "../types/controller.js";
import { buildShareUrl } from "../share-link.js";
import { element as el, type ElementAttrs } from "./compare-dom.js";
import { buildFilmstripFramePattern, PATTERN_FORMAT, PATTERN_VERSION } from "./compare-patterns.js";
import { buildCompareRunUrl, type CompareRunConfig } from "./compare-run-link.js";
import {
    comparisonTilingOptions,
    type CompareTilingOption as TilingOption,
    defaultComparisonSelection,
    wallTilingPickerOptions,
} from "./compare-tiling-options.js";
import { hashWithFocus, hashWithoutFocus, readFocusFromHash } from "./compare-route.js";
import {
    FEATURED_COMPARE_DEMO_LOOP_START,
    FEATURED_COMPARE_DEMO_SPEED,
    FEATURED_COMPARE_DEMO_STILL_FRAME,
} from "./compare-options.js";
import { createSeedPad } from "./compare-seed-pad.js";
import { createSeedPreview } from "./compare-seed-preview.js";
import {
    createFilmstripView,
    type FilmstripLoadOptions,
    type FilmstripViewController,
} from "./compare-filmstrip-view.js";
import { createFilmstripTransport } from "./compare-transport.js";
import { type FocusPaneServices } from "../pane/pane-core.js";
import { createCompareSavedControls } from "./compare-saved-controls.js";
// `?inline` keeps the stylesheet inside this chunk (not an emitted .css asset)
// while letting Vite's CSS minifier strip the comments and whitespace.
import COMPARE_PANEL_STYLES from "./compare-panel.css?inline";
import { ruleSupportsTilingFamily } from "../rule-compatibility.js";
import {
    MIN_WALL_TILINGS,
    WALL_HARD_TILING_LIMIT,
    wallCapacityMessage,
    wallTilingCapacity,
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
import { createCompareResultView } from "./compare-result-view.js";
import { createCompareAnalysisOverlay } from "./compare-analysis-overlay.js";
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
import { createCompareSetupStrip, WAIT_FOR_WALL_UPDATE } from "./compare-setup-strip.js";
import { createCompareWallForks } from "./compare-wall-forks.js";
import { createCompareExplainer, createComparisonHelp } from "./compare-explainer.js";
import {
    countLiveBits,
    normalizeSeedBits,
    projectSeedOntoFrameZero,
    reconstructSeedBits,
    toggleSeedBit,
} from "./compare-seed-bits.js";
import { isInteractiveShortcutTarget } from "./compare-shortcut-targets.js";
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
}

interface CompareWallHistoryIntent {
    readonly operation: CompareWallHistoryOperation;
    readonly label: string;
    readonly before: CompareWallSnapshot;
    readonly epoch: number;
}

interface ScheduledFilmstripRun {
    kind: "filmstrip";
    config: CompareRunConfig;
    playback?: FilmstripLoadOptions;
    runOptions: RunFilmstripOptions;
}

interface ScheduledAnalysisRun {
    kind: "analysis";
    request: CompareRequest;
    key: string;
}

type ScheduledCompareRun = ScheduledFilmstripRun | ScheduledAnalysisRun;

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
    /** When provided, begin/end open into the current board instead of a new tab. */
    onOpenPattern?: (pattern: PatternPayload) => void | Promise<void>;
    /** The content asks its host to dismiss it (e.g. after loading in place). */
    onRequestClose?: () => void;
    /** Host capability for a live focus pane or an explicit Lab fallback. */
    focusPaneServices?: FocusPaneServices;
    /** The Lab rule active when the wall is opened; used for the default wall setup. */
    getInitialRuleName?: () => string | null | undefined;
}

export interface ComparePanelContentHandle {
    /** The content root; mount it inside a dialog, a route, or any container. */
    element: HTMLElement;
    /** Call when the content becomes visible: load rules and refresh previews. */
    activate(): void;
    /** Call when the content is hidden so background work can be suspended. */
    deactivate(): void;
    /** Populate the workspace from a decoded run link without running it. */
    applyRunConfig(config: CompareRunConfig): Promise<void>;
    /** Apply a config, build the live filmstrip, and start looping playback. */
    runFeaturedDemo(config: CompareRunConfig): Promise<void>;
    /** Apply a default wall config and build the filmstrip without autoplaying. */
    runDefaultFilmstrip(config: CompareRunConfig): Promise<void>;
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

export function createComparePanelContent(
    options: ComparePanelContentOptions,
): ComparePanelContentHandle {
    ensureComparePanelStyles();
    const allTilings = comparisonTilingOptions(options.bootstrapData);
    const currentWallCapacity = (): number => wallTilingCapacity();
    const selection = createCompareTilingSelection(
        defaultComparisonSelection(allTilings),
        currentWallCapacity,
    );

    let rules: RuleDefinition[] = [];
    let rulesLoaded = false;
    let disposed = false;
    const analysisCache = new Map<string, SeedComparisonResult>();

    const form = createCompareRunConfigForm();
    const {
        ruleSelect,
        seedInput,
        shapeSelect,
        traversalSelect,
        wallGenerationsInput,
        analysisStepsInput,
        gridInput,
        isShapeMode,
    } = form;

    const seedPreview = createSeedPreview({
        backend: options.backend,
        getSeed: () => seedInput.value,
        getTraversal: () => traversalSelect.value,
        getGridSize: form.gridSize,
        getPattern: () => shapeSelect.value,
        getPreviewHref: ({ cellsById, preview }) =>
            buildShareUrl(
                {
                    format: PATTERN_FORMAT,
                    version: PATTERN_VERSION,
                    topology_spec: preview.topology_spec,
                    rule: selectedRuleName(),
                    cells_by_id: cellsById,
                },
                location.href,
            ),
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
    function applyAnalysisEdit(): void {
        updateSummary();
        if (analysisOverlay.isOpen()) {
            scheduleAnalysis();
        }
    }
    seedInput.addEventListener("input", () => {
        seedPad.syncFromSeed();
        applySetupEdit(redrawPreview);
    });
    traversalSelect.addEventListener("change", () => applySetupEdit(refreshPreview));
    gridInput.addEventListener("change", () => applySetupEdit(refreshPreview));
    gridInput.addEventListener("input", () => applySetupEdit());
    for (const type of ["input", "change"]) {
        wallGenerationsInput.addEventListener(type, () => applySetupEdit());
        analysisStepsInput.addEventListener(type, applyAnalysisEdit);
    }

    // "Run comparison" builds (or rebuilds) the live wall from the setup strip
    // and idle dock transport. The analytical table is a deeper workflow and
    // is named separately as "Run analysis".
    const runButton = el("button", { class: "compare-run compare-run-secondary", type: "button" }, [
        "Run analysis",
    ]);
    // Copy-link and configure collapse into compact dock icons rather than
    // labelled buttons competing with the transport.
    const copyRunButton = dockButton("⧉", "Copy link", {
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
    // Analysis is its own stage-wide surface (a dimmed overlay), not a cramped
    // inspector tail, so it gets a dock button beside the other surfaces.
    const analysisButton = dockButton("📊", "Analysis", {
        title: "Run a statistical analysis across the selected tilings",
        "aria-label": "Analyze the tilings",
        class: "compare-analysis-open",
    });
    // One click from the wall to the searchable tiling checklist: opens the
    // config sheet with the Tilings disclosure expanded and search focused.
    const tilingsButton = dockButton("⊞", "Tilings", {
        title: "Choose the tilings on the wall",
        "aria-label": "Choose tilings",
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
    // Edit mode: board clicks paint the shared seed (at gen 0) instead of
    // zooming; the ⤢ glyph stays the one zoom affordance while it is on.
    const editModeButton = dockButton("✎", "Edit seed", {
        title: "Edit the seed by painting boards",
        "aria-label": "Toggle edit mode",
        class: "compare-edit-toggle",
        "aria-pressed": "false",
        disabled: true,
    });
    const statusLine = el("div", {
        class: "compare-status",
        role: "status",
        "aria-live": "polite",
    });
    const setupStrip = createCompareSetupStrip(ruleSelect);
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
    const [resultsArea, renderResults, openResultPattern, closeResultMenu, disposeResultView] =
        createCompareResultView(
            options.backend,
            tilingLabels,
            liveColorForRule,
            highlightGeometry,
            statusLine,
            options.onOpenPattern,
            options.onRequestClose,
        );
    let filmstripView: FilmstripViewController | null = null;
    const workspaceStore = createCompareWorkspaceStore(currentRunConfig());
    const history = createCompareHistoryControls({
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
    const [filmstripArea, loadFilmstrip, showStageHero, updateStageCaption, setWallLoading] =
        createCompareFilmstripPresentation(createWallView, shapeSelect, ruleSelect);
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
                ? `Loaded tiling set "${saved.name}" with ${selection.size} tilings. ${wallCapacityMessage(currentWallCapacity())}`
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

    const workspaceScheduler = createLatestConfigScheduler<ScheduledCompareRun>({
        delayMs: 400,
        validate: (scheduled) =>
            scheduled.kind === "filmstrip" ? form.wallProblem() : form.analysisProblem(),
        execute: (scheduled, signal) =>
            scheduled.kind === "filmstrip"
                ? performFilmstrip(scheduled, signal)
                : performAnalysis(scheduled, signal),
        onInvalid: (message) => {
            statusLine.textContent = message;
            updateSummary();
        },
        onStateChange: ({ status, config, error }) => {
            workspaceStore.update((state) => ({
                ...state,
                operation: {
                    ...state.operation,
                    kind: status === "idle" ? null : (config?.kind ?? null),
                    status,
                    error: error instanceof Error ? error.message : error ? String(error) : null,
                },
            }));
            // The operation slice drives the summary subscription; no manual
            // updateSummary is needed for the button/status refresh.
        },
    });
    const forks = createCompareWallForks({
        services: options.focusPaneServices,
        bootstrapData: options.bootstrapData,
        getFilmstrip: () => workspaceStore.getState().results.filmstrip,
        getView: () => filmstripView,
        openInLab: (pattern) => void openResultPattern(pattern),
        onRunWallFromHere: adoptForkStateAsSeed,
        onForksChange: (forkedBoards) =>
            workspaceStore.update((state) => ({ ...state, forkedBoards })),
        showStatus: (message) => {
            statusLine.textContent = message;
        },
    });
    // Features ask for the capability they need; they do not infer it from a
    // server/standalone host name or a nullable service.
    const focusLiveEnabled = options.focusPaneServices?.liveForks.kind === "supported";

    // The focused board is mirrored into the hash (`&focus=<geometry>`) so speaker
    // view is shareable and the browser back button returns to the gallery.
    function mirrorFocusToHash(geometry: string | null): void {
        workspaceStore.update((state) => ({ ...state, focusedBoard: geometry }));
        const current = window.location.hash;
        const next =
            geometry === null ? hashWithoutFocus(current) : hashWithFocus(current, geometry);
        if (next === current) {
            return;
        }
        if (next === "") {
            window.history.replaceState(
                null,
                "",
                `${window.location.pathname}${window.location.search}`,
            );
        } else {
            window.location.hash = next;
        }
    }

    function applyFocusFromHash(): void {
        const filmstrip = workspaceStore.getState().results.filmstrip;
        if (!filmstripView || !filmstrip) {
            return;
        }
        const requested = readFocusFromHash(window.location.hash);
        if (
            requested !== null &&
            !filmstrip.tilings.some((tiling) => tiling.geometry === requested)
        ) {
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

    // ------ Edit mode: paint the shared seed by clicking board cells (gen 0) ------
    //
    // A frame-0 cell pulls back to a bit through the board's `seed_order`
    // (bit i of the seed lands on seed_order[i]), so a paint toggles that bit,
    // re-projects generation 0 onto every board immediately (exact, not an
    // approximation), and debounces the authoritative re-run that recomputes
    // the evolution frames. Mid-timeline edits have no seed representation --
    // they will fork the board live in a later phase; for now they hint.
    let editMode = false;

    function normalizedSeedBits(): string {
        return normalizeSeedBits(seedInput.value);
    }

    /** Re-project the seed onto every board's generation 0 and re-render them. */
    function showSeedOnFrameZero(bits: string): void {
        const { filmstrip } = workspaceStore.getState().results;
        if (!filmstrip || !filmstripView) {
            return;
        }
        const projected = projectSeedOntoFrameZero(filmstrip, bits);
        workspaceStore.update((state) => ({
            ...state,
            results: { ...state.results, filmstrip: projected.filmstrip },
        }));
        for (const tiling of projected.changed) {
            filmstripView.updateBoardData(tiling);
        }
    }

    function scheduledFilmstripRun(
        playback?: FilmstripLoadOptions,
        runOptions: RunFilmstripOptions = {},
    ): ScheduledFilmstripRun {
        return {
            kind: "filmstrip",
            config: syncWorkspaceConfiguration(),
            runOptions,
            ...(playback === undefined ? {} : { playback }),
        };
    }

    // A single 400ms latest-config-wins queue covers painting and every setup
    // mutation. HTTP work is aborted; Pyodide may finish but cannot install a
    // stale result because the scheduler's signal is checked before rendering.
    function scheduleWallRerun(): void {
        workspaceScheduler.schedule(scheduledFilmstripRun(undefined, { quietUpdate: true }));
    }

    function setEditMode(next: boolean): void {
        if (editMode === next) {
            return;
        }
        editMode = next;
        editModeButton.setAttribute("aria-pressed", next ? "true" : "false");
        editModeButton.classList.toggle("is-active", next);
        const rewoundToSeed =
            next && filmstripView !== null && filmstripView.currentFrameIndex() !== 0;
        if (rewoundToSeed) {
            filmstripTransport.reset();
        }
        filmstripView?.setEditMode(next);
        if (next) {
            statusLine.textContent = rewoundToSeed
                ? "Edit mode — returned to generation 0 so paints update the shared seed."
                : "Edit mode — click cells to edit the shared seed.";
        } else {
            statusLine.textContent = "";
        }
    }

    function handlePaintCell(geometry: string, cellId: string): void {
        const filmstrip = workspaceStore.getState().results.filmstrip;
        if (!filmstrip || !filmstripView) {
            return;
        }
        const tiling = filmstrip.tilings.find((entry) => entry.geometry === geometry);
        if (!tiling) {
            statusLine.textContent = "This board cannot edit the seed.";
            return;
        }
        const frameIndex = filmstripView.currentFrameIndex();
        if (frameIndex !== 0) {
            filmstripTransport.reset();
        }
        const order = tiling.seed_order;
        if (!order || order.length === 0) {
            statusLine.textContent = "This board cannot edit the seed.";
            return;
        }
        const bitIndex = order.indexOf(cellId);
        if (bitIndex < 0) {
            return;
        }
        history.clear();

        // A named-shape seed has no bit-string; convert it on first paint by
        // pulling this board's generation 0 back through its traversal. The
        // conversion is geometry-specific, so the other boards re-project from
        // the bits (a visible one-time reflow -- see the Gate 0 findings).
        let converted = false;
        if (isShapeMode()) {
            seedInput.value = reconstructSeedBits(order, tiling.frames[0] ?? {});
            shapeSelect.value = "";
            syncShapeMode();
            // Programmatic select writes fire no "change" event, so refetch the
            // placement previews here: the cached shape-mode responses carry
            // shape_cells but no traversal order, and redrawing bits against
            // them renders every thumbnail empty.
            refreshPreview();
            converted = true;
        }

        const toggled = toggleSeedBit(normalizedSeedBits(), bitIndex);
        seedInput.value = toggled;
        seedPad.syncFromSeed();
        redrawPreview();
        updateSummary();

        showSeedOnFrameZero(toggled);
        statusLine.textContent = converted
            ? "Shape converted to an editable seed — every board now runs from it."
            : "Seed updated — re-running the wall…";
        scheduleWallRerun();
    }

    // Inspector removal drops the selected tiling instantly. If setup work is
    // already queued, replace that pending run with the same latest settings
    // applied to the survivor set.
    function removeBoardFromWall(geometry: string): void {
        if (!selection.has(geometry)) {
            return;
        }
        // The two-board floor is enforced against the pending selection, not the
        // displayed strip. Removal is local and instant now, so a rapid burst of
        // clicks simply stops at the floor -- there is no debounced rebuild to
        // outrun (the earlier race that collapsed the wall to the empty hero).
        const displayedBoardCount =
            workspaceStore.getState().results.filmstrip?.tilings.length ?? selection.size;
        if (selection.size <= MIN_WALL_TILINGS || displayedBoardCount <= MIN_WALL_TILINGS) {
            statusLine.textContent = "Keep at least two tilings on the wall.";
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
        const pendingKind =
            beforeRemoval.operation.status === "pending" ||
            (beforeRemoval.operation.status === "updating" && !beforeRemoval.operation.executing)
                ? beforeRemoval.operation.kind
                : null;
        selection.remove(geometry);
        forks.discard(geometry);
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
        updateStageCaption(nextConfig);
        statusLine.textContent = `Removed ${tiling?.label || geometry}. ${filmstripReadyStatus(
            workspaceStore.getState().playback.playing,
        )}`;
        renderTilingChecklist();
        refreshPreview();
        updateSummary();
        const after = captureWallSnapshot();
        if (after && pendingKind !== "filmstrip") {
            history.record({
                operation: "remove",
                label: `Remove ${tiling?.label || geometry}`,
                before,
                after,
            });
        }

        if (pendingKind === "filmstrip") {
            scheduleWallRerun();
        } else if (pendingKind === "analysis") {
            scheduleAnalysis();
        }
    }

    function openReplacePickerForSelectedBoard(): void {
        const geometry = selectedBoardGeometry();
        const pickerAnchor =
            toolbelt.element.closest<HTMLElement>(".compare-filmstrip-board") ?? inspectorBody;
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
            window.history.replaceState(
                null,
                "",
                `${window.location.pathname}${window.location.search}${hashWithFocus(
                    window.location.hash,
                    nextGeometry,
                )}`,
            );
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
        if (selection.atCapacity()) {
            statusLine.textContent = wallCapacityMessage(currentWallCapacity());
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

    editModeButton.addEventListener("click", () => setEditMode(!editMode));

    /**
     * Rejoin the shared clock: pull a fork's current live cells back to a
     * bit-string through the board's traversal (same pull-back as a gen-0
     * paint), make that the shared seed, and re-run the wall — every board
     * restarts from this state as its generation 0, and the re-run disposes
     * the fork it came from. Multi-state cells collapse to alive (the shared
     * seed is binary); generation numbering restarts by design.
     */
    function adoptForkStateAsSeed(geometry: string, cellsById: Record<string, number>): void {
        const filmstrip = workspaceStore.getState().results.filmstrip;
        if (!filmstrip) {
            return;
        }
        const order = filmstrip.tilings.find((entry) => entry.geometry === geometry)?.seed_order;
        if (!order || order.length === 0) {
            statusLine.textContent = "This board cannot rebuild the shared seed.";
            return;
        }
        history.clear();
        if (isShapeMode()) {
            shapeSelect.value = "";
            syncShapeMode();
            // Same as the gen-0 paint conversion: a programmatic source switch
            // must refetch previews or they render the bits against stale
            // shape-mode responses that have no traversal order.
            refreshPreview();
        }
        seedInput.value = reconstructSeedBits(order, cellsById);
        seedPad.syncFromSeed();
        redrawPreview();
        updateSummary();
        statusLine.textContent = "Re-running every board from the forked state…";
        void runFilmstrip();
    }

    function handleFocusChanged(geometry: string | null): void {
        // Forks are per-board and outlive a focus change: leaving a forked
        // board keeps it running as a live tile in the gallery instead of
        // tearing it down.
        mirrorFocusToHash(geometry);
        if (geometry !== null) {
            workspaceStore.update((state) => ({ ...state, selectedBoard: geometry }));
            // On a wide layout the inspector is a side column, so focusing a
            // board opens it beside the hero (its stats and the toolbelt). On a
            // narrow layout the inspector is a full overlay with a backdrop that
            // would bury the very board just focused, so leave it to the ⓘ
            // button there.
            if (window.innerWidth >= 960) {
                workspaceLayout.openInspector();
            }
        }
        // Seed editing is edit mode's job in either layout (paint gen 0 for
        // the shared seed, any later gen to fork the board live), so speaker
        // view only changes the stage layout -- the seed pad stays in the
        // config sheet for bit-level control.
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
        });
    }

    function showRunConfig(config: CompareRunConfig): void {
        form.write(config);
        seedPad.syncFromSeed();
        syncShapeMode();
    }

    function replaceFocusInHash(geometry: string | null): void {
        const next =
            geometry === null
                ? hashWithoutFocus(window.location.hash)
                : hashWithFocus(window.location.hash, geometry);
        const suffix = next === "" ? "" : next;
        window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${window.location.search}${suffix}`,
        );
    }

    async function restoreWallSnapshot(
        snapshot: CompareWallSnapshot,
        isCurrent: () => boolean,
    ): Promise<boolean> {
        workspaceScheduler.cancel(() => true);
        operationCoordinator.invalidate();
        filmstripView?.closeTilingPicker();
        filmstripTransport.pause();
        forks.discardAll();
        clearFailedWallUpdate();
        setRunning(true);
        statusLine.textContent = "Restoring wall history…";

        showRunConfig(snapshot.configuration);
        selection.replaceAll(new Set(snapshot.configuration.geometries));
        workspaceStore.update((state) => ({
            ...state,
            configuration: snapshot.configuration,
            orderedBoards: snapshot.orderedBoards,
            selectedBoard: snapshot.selectedBoard,
            focusedBoard: snapshot.focusedBoard,
            results: {
                filmstrip: snapshot.filmstrip,
                filmstripKey: snapshot.resultKey,
                analysis: null,
                analysisKey: null,
            },
            playback: {
                frameIndex: snapshot.frameIndex,
                playing: snapshot.playing,
            },
            operation: {
                kind: null,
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
        });
        if (disposed || !isCurrent()) {
            return false;
        }
        filmstripView?.setSelectedBoard(snapshot.selectedBoard);
        filmstripView?.focus(snapshot.focusedBoard);
        stageMain.classList.toggle("is-speaker", snapshot.focusedBoard !== null);
        updateStageCaption(snapshot.configuration);
        updateSummary();
        statusLine.textContent = filmstripReadyStatus(snapshot.playing);
        return true;
    }

    async function forkFocusedBoardLive(): Promise<void> {
        const geometry = selectedBoardGeometry();
        if (!filmstripView || !geometry) {
            return;
        }
        await forks.fork(geometry, filmstripView.currentFrameIndex());
    }

    function openFocusedBoardInLab(): void {
        const geometry = selectedBoardGeometry();
        const filmstrip = workspaceStore.getState().results.filmstrip;
        if (!filmstripView || !filmstrip || !geometry) {
            return;
        }
        const tiling = filmstrip.tilings.find((candidate) => candidate.geometry === geometry);
        if (!tiling) {
            return;
        }
        const pattern = buildFilmstripFramePattern(
            filmstrip,
            tiling,
            filmstripView.currentFrameIndex(),
        );
        if (!pattern) {
            statusLine.textContent = "This generation cannot be opened in the Lab.";
            return;
        }
        void openResultPattern(pattern);
    }

    function filmstripReadyStatus(playing: boolean): string {
        const count = workspaceStore.getState().results.filmstrip?.tilings.length ?? 0;
        const boards = `${count} tiling${count === 1 ? "" : "s"}`;
        return playing
            ? `Playing ${boards} in lockstep.`
            : `Filmstrip ready — ${boards}. Press play.`;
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

    const toolbelt = createCompareHeroToolbelt({
        canEditLive: focusLiveEnabled,
        copyRunButton,
        onBack: () => filmstripView?.focus(null),
        onOpenInLab: openFocusedBoardInLab,
        onEditLive: () => void forkFocusedBoardLive(),
        onReplace: openReplacePickerForSelectedBoard,
        onRemove: removeSelectedBoard,
    });
    const compactToolbeltHome = el("div", {
        class: "compare-selected-actions-home",
        "aria-label": "Selected tiling actions",
    });

    const stageMain = el("div", { class: "compare-stage-main" }, [
        staleResultNotice,
        compactToolbeltHome,
        filmstripArea,
    ]);
    const explainer = createCompareExplainer({
        tilings: allTilings,
        canEditLive: focusLiveEnabled,
    });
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
    });

    // Setup tabs coordinate the persistent desktop sidebars and the exclusive
    // narrow-screen drawers without recreating their interactive content. Seed
    // source is edited only here: the toolbar button opens this panel and
    // focuses this canonical select; Rule remains visible in the toolbar.
    const configTabs = createCompareConfigTabs({
        setup: [
            el("div", { class: "compare-form" }, [
                labeledField("Seed", shapeSelect),
                labeledField("Traversal", traversalSelect),
                labeledField("Wall generations", wallGenerationsInput),
                labeledField("Analysis steps", analysisStepsInput),
                labeledField("Grid size", gridInput),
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
    const toolbeltGalleryHome = (): HTMLElement =>
        window.innerWidth < 960 ? compactToolbeltHome : inspectorBody;

    const boardWall = el("main", { class: "compare-stage compare-board-wall" }, [stageFrame]);
    const wallWorkspace = el("div", { class: "compare-wall-workspace" }, [
        setupStrip.element,
        boardWall,
    ]);
    const dock = el("div", { class: "compare-dock" }, [
        filmstripTransport.element,
        editModeButton,
        tilingsButton,
        configButton,
        analysisButton,
        inspectorButton,
        statusLine,
    ]);
    const workspaceLayout = createCompareWorkspaceLayout({
        setup: configSheet,
        boardWall: wallWorkspace,
        inspector,
        dock,
        setupToggle: configButton,
        inspectorToggle: inspectorButton,
    });
    const analysisOverlay = createCompareAnalysisOverlay({
        opener: analysisButton,
        runButton,
        resultsArea,
        setBackgroundInert: (inert) => workspaceLayout.element.toggleAttribute("inert", inert),
        // Opening runs the analysis on the current wall, or rebuilds it first.
        onOpen: () => {
            if (isFilmstripCurrent()) {
                scheduleAnalysis();
            } else {
                scheduleWallRerun();
            }
        },
        onClose: () => {
            workspaceScheduler.cancel((scheduled) => scheduled.kind === "analysis");
            if (operationCoordinator.cancel("analysis")) {
                const { results, playback } = workspaceStore.getState();
                statusLine.textContent = results.filmstrip
                    ? filmstripReadyStatus(playback.playing)
                    : "Analysis cancelled.";
            }
        },
    });
    const root = el("div", { class: "compare-content" }, [
        workspaceLayout.element,
        analysisOverlay.element,
        history.element,
    ]);

    renderTilingChecklist();
    savedControls.refresh();

    // The explainer is purely store-derived: inspected board, the wall result,
    // and the current frame index. Subscribing to exactly that slice means a
    // frame tick refreshes the explainer without touching the summary, and no
    // mutation site has to remember to call updateExplainer.
    const selectExplainerState = (state: ReturnType<typeof workspaceStore.getState>) =>
        [inspectedBoard(state), state.results.filmstrip, state.playback.frameIndex] as const;
    const updateExplainer = ([inspectedGeometry, filmstrip, frameIndex]: ReturnType<
        typeof selectExplainerState
    >): void => explainer.update({ inspectedGeometry, filmstrip, frameIndex });
    storeRenderSubscriptions.push(
        subscribeSelector(workspaceStore, selectExplainerState, updateExplainer),
    );
    updateExplainer(selectExplainerState(workspaceStore.getState()));

    // The summary's store-derived inputs: the operation lifecycle, the wall
    // result and its key, focus/selection, and fork membership. Folding
    // forkedBoards to a joined string keeps every selector element a primitive
    // or stable reference (the frozen array is a fresh object each update), so
    // the slice only changes on a genuine change. It deliberately omits
    // playback, so the clock ticking never re-runs the summary. The summary
    // also depends on local UI state (the selection Set, config fields), which
    // still triggers updateSummary imperatively from those event handlers.
    storeRenderSubscriptions.push(
        subscribeSelector(
            workspaceStore,
            (state) =>
                [
                    state.operation.status,
                    state.operation.executing,
                    state.operation.kind,
                    state.operation.wallUpdateFailed,
                    state.results.filmstrip,
                    state.results.filmstripKey,
                    state.focusedBoard,
                    state.selectedBoard,
                    state.forkedBoards.join(","),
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
                const showingReadyLine =
                    currentStatus.startsWith("Filmstrip ready — ") ||
                    currentStatus.startsWith("Playing ") ||
                    currentStatus.startsWith("Removed ");
                if (showingReadyLine) {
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
        const problem = form.wallProblem();
        const setup = setupStrip.showStatus({
            problem,
            selectedCount: selection.size,
            hasWall: filmstrip !== null,
            matchesWall: isFilmstripCurrent(),
            operation,
        });
        // The dock's idle play button shares the same gate as the setup strip's.
        filmstripTransport.setIdleRunEnabled(setup.canRun);
        copyRunButton.disabled = running || selection.size === 0 || problem !== null;
        // Painting needs boards on the stage; the toggle waits for a run.
        editModeButton.disabled = running || !filmstrip;
        editModeButton.title = running ? WAIT_FOR_WALL_UPDATE : "Edit the seed by painting boards";
        inspectorButton.disabled = filmstrip === null;
        updateAnalysisButton();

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
            forked: inspected !== null && forks.has(inspected),
            running,
            updateFailed: operation.wallUpdateFailed,
            boardCount: filmstrip?.tilings.length ?? 0,
        });
        updateSetupSummary();
    }

    function updateAnalysisButton(): void {
        const { status, kind, executing } = workspaceStore.getState().operation;
        const problem = form.analysisProblem();
        const ownsOperation = kind === "analysis";
        const queued =
            ownsOperation && (status === "pending" || (status === "updating" && !executing));
        runButton.disabled = executing || selection.size === 0 || problem !== null;
        runButton.textContent =
            ownsOperation && status === "failed"
                ? "Retry analysis"
                : queued
                  ? "Run now"
                  : executing
                    ? "Running…"
                    : "Run analysis";
        runButton.title = executing
            ? WAIT_FOR_WALL_UPDATE
            : (problem ?? "Run the selected tilings as a longer statistical analysis");
    }

    function selectedRuleName(): string {
        return ruleSelect.value || rules[0]?.name || "conway";
    }

    function selectedRule(): RuleDefinition | null {
        return rules.find((rule) => rule.name === selectedRuleName()) ?? null;
    }

    function updateSetupSummary(): void {
        const ruleLabel = selectedRule()?.display_name ?? selectedRuleName();
        const selectedSeedLabel =
            shapeSelect.selectedOptions[0]?.textContent?.replace(/^Shape:\s*/, "") ?? "Bits";
        const bits = normalizedSeedBits();
        const liveCells = countLiveBits(bits);
        const seedLabel = isShapeMode() ? selectedSeedLabel : `Bits · ${liveCells} live`;
        setupStrip.showSeed(
            seedLabel,
            isShapeMode()
                ? `Named seed: ${selectedSeedLabel}`
                : `${liveCells} live cells across ${bits.length} bits`,
        );
        setupStrip.showTilings(`${selection.size} selected`, tilingPicker.summaryText());
        ruleSelect.title = ruleLabel;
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

    function preferredInitialRuleName(): string | null {
        const candidate = options.getInitialRuleName?.();
        return typeof candidate === "string" && candidate.length > 0 ? candidate : null;
    }

    function ruleSupportsEveryGeometry(ruleName: string, geometries: readonly string[]): boolean {
        const rule = ruleByName(ruleName);
        if (!rule) {
            return false;
        }
        return geometries.every((geometry) => {
            const option = allTilings.find((tiling) => tiling.geometry === geometry);
            return option ? tilingCompatibleWithRule(rule, option) : false;
        });
    }

    function defaultFilmstripConfig(config: CompareRunConfig): CompareRunConfig {
        const preferredRuleName = preferredInitialRuleName();
        if (
            preferredRuleName &&
            selectHasValue(ruleSelect, preferredRuleName) &&
            ruleSupportsEveryGeometry(preferredRuleName, config.geometries)
        ) {
            return { ...config, rule: preferredRuleName };
        }
        return config;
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
            const response = await options.backend.getRules();
            // A wall compares multiple topology families by definition. Keep
            // tiling-specific rules in the Lab, where their compatible tiling
            // can be selected explicitly, and expose only universal rules here.
            rules = response.rules.filter(
                (rule) => rule.supports_all_topologies && rule.compatible_tiling_families === null,
            );
        } catch {
            rules = [];
        }
        rulesLoaded = true;
        ruleSelect.replaceChildren(
            ...rules.map((rule) =>
                el("option", { value: rule.name, textContent: rule.display_name ?? rule.name }),
            ),
        );
        const preferredRuleName = preferredInitialRuleName();
        const conway = rules.find((rule) => rule.name === "conway");
        if (preferredRuleName && selectHasValue(ruleSelect, preferredRuleName)) {
            ruleSelect.value = preferredRuleName;
        } else if (conway) {
            ruleSelect.value = "conway";
        }
        ruleSelect.addEventListener("change", () => {
            history.clear();
            pruneSelectionForSelectedRule({ selectAllIfEmpty: true });
            renderTilingChecklist();
            refreshPreview();
            updateSummary();
            scheduleWallRerun();
        });
        pruneSelectionForSelectedRule({ selectAllIfEmpty: true });
        renderTilingChecklist();
    }

    function setRunning(next: boolean): void {
        workspaceStore.update((state) => ({
            ...state,
            operation: { ...state.operation, executing: next },
        }));
        runButton.textContent = next ? "Running…" : "Run analysis";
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
        updateSetupSummary();
    }

    async function applyRunConfig(config: CompareRunConfig): Promise<void> {
        history.clear();
        // A loaded run replaces the entire wall. Older backend work may still
        // settle, but it no longer owns any visible or busy state.
        operationCoordinator.invalidate();
        clearFailedWallUpdate();
        await ensureRules();
        if (disposed) {
            return;
        }

        const requestedRuleAvailable =
            rules.length === 0 || selectHasValue(ruleSelect, config.rule);
        showRunConfig(config);

        const knownGeometries = new Set(allTilings.map((tiling) => tiling.geometry));
        const omitted = selection.replaceAll(
            new Set(config.geometries.filter((geometry) => knownGeometries.has(geometry))),
        );
        renderTilingChecklist();
        refreshPreview();
        resultsArea.replaceChildren();
        showStageHero(true);
        stageMain.classList.remove("is-speaker");
        workspaceStore.update((state) => ({
            ...state,
            results: { ...state.results, filmstrip: null, filmstripKey: null },
        }));
        mirrorFocusToHash(null);
        // The loaded config replaces the current wall wholesale: tear down any
        // live forks with it and unbind the shared clock, or the transport
        // keeps playing the old, now-hidden boards instead of offering to run
        // the loaded comparison.
        forks.discardAll();
        filmstripView?.detachPlayer();
        setWallLoading(null);
        updateSummary();
        const configProblem = form.wallProblem();
        const notices = [
            ...(!requestedRuleAvailable
                ? [
                      `Rule "${config.rule}" is tiling-specific or unavailable on the wall; using ${selectedRule()?.display_name ?? selectedRuleName()}.`,
                  ]
                : []),
            ...(omitted > 0 ? [wallCapacityMessage(currentWallCapacity())] : []),
            ...(configProblem ? [configProblem] : []),
        ];
        statusLine.textContent = `Loaded run link — ${selection.size} tilings ready.${notices.length > 0 ? ` ${notices.join(" ")}` : ""}`;
        scheduleWallRerun();
    }

    async function runFeaturedDemo(config: CompareRunConfig): Promise<void> {
        await ensureRules();
        await applyRunConfig(defaultFilmstripConfig(config));
        // Reduced motion: rest on a lively frame instead of animating. Otherwise
        // autoplay and loop only the lively sub-window at a calmer speed.
        const playback: FilmstripLoadOptions = prefersReducedMotion()
            ? { initialFrame: FEATURED_COMPARE_DEMO_STILL_FRAME }
            : {
                  autoplay: true,
                  initialFrame: FEATURED_COMPARE_DEMO_LOOP_START,
                  loopStart: FEATURED_COMPARE_DEMO_LOOP_START,
                  speedMultiplier: FEATURED_COMPARE_DEMO_SPEED,
              };
        await runFilmstrip(playback);
    }

    async function runDefaultFilmstrip(config: CompareRunConfig): Promise<void> {
        await ensureRules();
        await applyRunConfig(defaultFilmstripConfig(config));
        await runFilmstrip();
    }

    function highlightGeometry(geometry: string | null): void {
        resultsArea.querySelectorAll<SVGElement>("[data-geometry]").forEach((node) => {
            node.classList.toggle(
                "is-dimmed",
                geometry !== null && node.getAttribute("data-geometry") !== geometry,
            );
        });
    }

    function scheduledAnalysisRun(): ScheduledAnalysisRun {
        const request = form.analysisRequest(selectedRuleName(), selection.geometries());
        return { kind: "analysis", request, key: JSON.stringify(request) };
    }

    function scheduleAnalysis(): void {
        if (selection.size === 0) {
            statusLine.textContent = "Select at least one tiling to run analysis.";
            return;
        }
        workspaceScheduler.schedule(scheduledAnalysisRun());
    }

    function runComparison(): Promise<void> {
        if (disposed || selection.size === 0) {
            return Promise.resolve();
        }
        return workspaceScheduler.runNow(scheduledAnalysisRun());
    }

    async function performAnalysis(
        scheduled: ScheduledAnalysisRun,
        signal: AbortSignal,
    ): Promise<void> {
        const cached = analysisCache.get(scheduled.key);
        if (cached) {
            renderResults(cached);
            workspaceStore.update((state) => ({
                ...state,
                results: { ...state.results, analysis: cached, analysisKey: scheduled.key },
            }));
            statusLine.textContent = `Analysis ready — ${cached.results.length} tilings (cached).`;
            return;
        }
        const { request } = scheduled;
        const ticket = operationCoordinator.begin("analysis");
        statusLine.textContent = `Updating analysis for ${request.geometries?.length ?? selection.size} tilings…`;

        try {
            const comparison = await options.backend.compareSeed(request, { signal });
            if (signal.aborted || !operationCoordinator.owns(ticket)) {
                return;
            }
            analysisCache.set(scheduled.key, comparison);
            renderResults(comparison);
            workspaceStore.update((state) => ({
                ...state,
                results: { ...state.results, analysis: comparison, analysisKey: scheduled.key },
            }));
            const sourceDesc = request.pattern
                ? `shape "${request.pattern}"`
                : `${comparison.seed_bits} bits`;
            statusLine.textContent = `Done — ${comparison.results.length} tilings, ${sourceDesc}.`;
        } catch (error) {
            if (signal.aborted || !operationCoordinator.owns(ticket)) {
                return;
            }
            statusLine.textContent = `Error: ${error instanceof Error ? error.message : String(error)}`;
            throw error;
        } finally {
            operationCoordinator.finish(ticket);
        }
    }

    function createWallView(): FilmstripViewController {
        const view = createFilmstripView({
            backend: options.backend,
            transport: filmstripTransport,
            getLiveColor: () => liveColorForRule(selectedRuleName()),
            loop: true,
            onFocusChange: handleFocusChanged,
            onFrameChange: () => {
                // Publishing the frame index re-renders the explainer through
                // its subscription; the summary stays put as the clock ticks.
                workspaceStore.update((state) => ({
                    ...state,
                    playback: {
                        ...state.playback,
                        frameIndex: filmstripView?.currentFrameIndex() ?? 0,
                    },
                }));
                forks.noteClockMove();
            },
            onPaintCell: handlePaintCell,
            tilingOptions: wallTilingPickerOptions(allTilings),
            onReplaceBoard: replaceBoardOnWall,
            onAddBoard: addBoardToWall,
            canAddBoard: () => !selection.atCapacity(),
            addBoardDisabledReason: () => wallCapacityMessage(currentWallCapacity()),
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
        view.setHeroToolbeltHome(toolbeltGalleryHome());
        const operation = workspaceStore.getState().operation;
        view.setManagementBusy(operation.executing);
        view.setManagementBlocked(
            operation.wallUpdateFailed ? FAILED_UPDATE_MANAGEMENT_REASON : null,
        );
        view.setEditMode(editMode);
        return view;
    }

    async function performFilmstrip(
        scheduled: ScheduledFilmstripRun,
        signal: AbortSignal,
    ): Promise<void> {
        if (disposed) {
            return;
        }
        const { config: runConfig, playback, runOptions } = scheduled;
        // The authoritative result owns each board slot, so any live forks are torn down first.
        forks.discardAll();
        if (runConfig.geometries.length < MIN_WALL_TILINGS) {
            statusLine.textContent = "Select at least two tilings to run a comparison.";
            showStageHero(true);
            setWallLoading(null);
            return;
        }
        if (runConfig.geometries.length > WALL_HARD_TILING_LIMIT) {
            statusLine.textContent = wallCapacityMessage(WALL_HARD_TILING_LIMIT);
            return;
        }
        const hadFilmstrip = workspaceStore.getState().results.filmstrip !== null;
        const loadingMessage = hadFilmstrip ? "Updating comparison..." : "Building comparison...";
        const showLoadingOverlay = !runOptions.quietUpdate || !hadFilmstrip;
        const ticket = operationCoordinator.begin("filmstrip");
        statusLine.textContent = `${loadingMessage} ${runConfig.geometries.length} tilings…`;
        if (showLoadingOverlay) {
            setWallLoading(loadingMessage);
        }

        const requestKey = runConfigKey(runConfig);
        const request: FilmstripRequest = {
            seed: runConfig.seed,
            rule: runConfig.rule,
            traversal: runConfig.traversal,
            // The setup field is validated against the backend's filmstrip ceiling.
            frames: runConfig.frames,
            grid_size: runConfig.grid_size,
            geometries: runConfig.geometries,
            ...(runConfig.pattern === undefined ? {} : { pattern: runConfig.pattern }),
        };

        try {
            const filmstrip = await options.backend.requestFilmstrip(request, { signal });
            if (signal.aborted || !operationCoordinator.owns(ticket)) {
                return;
            }
            workspaceStore.update((state) => ({
                ...state,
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
                ...(playback ?? {}),
                ...(hadFilmstrip ? { preserveBoards: true } : {}),
            });
            if (signal.aborted || !operationCoordinator.owns(ticket)) {
                return;
            }
            // Honour a deep-linked focus (e.g. #/compare&focus=square) now that boards exist.
            applyFocusFromHash();
            filmstripView?.setSelectedBoard(selectedBoardGeometry());
            clearFailedWallUpdate();
            updateStageCaption(runConfig);
            statusLine.textContent = filmstripReadyStatus(
                workspaceStore.getState().playback.playing,
            );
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
            if (analysisOverlay.isOpen()) {
                scheduleAnalysis();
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
    function onHashChangeFocus(): void {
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

    function focusComparisonRuleIfOpen(): void {
        if (
            configSheet.classList.contains("is-open") &&
            configTabs.isActive("setup") &&
            !ruleSelect.disabled
        ) {
            ruleSelect.focus();
        }
    }

    function focusComparisonRule(): void {
        openConfigSheet("setup");
        focusComparisonRuleIfOpen();
        window.requestAnimationFrame(focusComparisonRuleIfOpen);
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
                focusComparisonRule();
                return;
            case "copy-run-link":
                copyRunLink();
        }
    }

    function focusSeedEditorIfOpen(): void {
        if (
            configSheet.classList.contains("is-open") &&
            configTabs.isActive("setup") &&
            !shapeSelect.disabled
        ) {
            shapeSelect.focus();
        }
    }

    function openSeedSheet(): void {
        openConfigSheet("setup");
        focusSeedEditorIfOpen();
        window.requestAnimationFrame(focusSeedEditorIfOpen);
    }

    runButton.addEventListener("click", () => void runComparison());
    retryWallUpdateButton.addEventListener("click", () => void workspaceScheduler.retry());
    setupStrip.runButton.addEventListener("click", () => {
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
    analysisButton.addEventListener("click", () => {
        if (!analysisOverlay.close()) {
            analysisOverlay.open();
        }
    });
    setupStrip.seedButton.addEventListener("click", openSeedSheet);
    setupStrip.tilingsButton.addEventListener("click", openTilingsSheet);
    tilingsButton.addEventListener("click", openTilingsSheet);
    configSheetCloseButton.addEventListener("click", workspaceLayout.closeSetup);
    inspectorCloseButton.addEventListener("click", workspaceLayout.closeInspector);
    window.addEventListener("hashchange", onHashChangeFocus);
    const onWallCapacityChange = (): void => {
        renderTilingChecklist();
        filmstripView?.refreshAddControl();
        filmstripView?.setHeroToolbeltHome(toolbeltGalleryHome());
    };
    window.addEventListener("resize", onWallCapacityChange);

    return {
        element: root,
        activate(): void {
            void ensureRules();
            refreshPreview();
            highlightGeometry(null);
        },
        deactivate(): void {
            filmstripTransport.pause();
            forks.discardAll();
            analysisOverlay.close({ restoreFocus: false });
            closeResultMenu();
        },
        applyRunConfig,
        runFeaturedDemo,
        runDefaultFilmstrip,
        reportRunLinkError(message: string): void {
            statusLine.textContent = message;
        },
        executeMenuCommand,
        handleEscape(): boolean {
            if (filmstripView?.closeTilingPicker()) {
                return true;
            }
            if (closeResultMenu()) {
                return true;
            }
            // Peel the analysis overlay before the config sheet / speaker view.
            if (analysisOverlay.close()) {
                return true;
            }
            return false;
        },
        closeConfigIfOpen,
        exitFocusIfAny(): boolean {
            if (workspaceStore.getState().focusedBoard !== null && filmstripView) {
                filmstripView.focus(null);
                return true;
            }
            return false;
        },
        handleHistoryKey: history.handleKey,
        handlePlaybackKey(event: KeyboardEvent): boolean {
            // Only claim playback keys once a live filmstrip exists, so typing in
            // the config fields (and plain Space) behaves normally until then.
            // Controls and custom keyboard widgets own their focused keystrokes;
            // a component may also have claimed the key before it bubbles here.
            if (
                !workspaceStore.getState().results.filmstrip ||
                event.defaultPrevented ||
                isInteractiveShortcutTarget(event.target)
            ) {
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
            return false;
        },
        dispose(): void {
            disposed = true;
            storeRenderSubscriptions.forEach((unsubscribe) => unsubscribe());
            operationCoordinator.dispose();
            workspaceScheduler.dispose();
            workspaceLayout.dispose();
            window.removeEventListener("hashchange", onHashChangeFocus);
            window.removeEventListener("resize", onWallCapacityChange);
            forks.discardAll();
            seedPad.dispose();
            seedPreview.dispose();
            disposeResultView();
            filmstripView?.dispose();
        },
    };
}
