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
import { element as el } from "./compare-dom.js";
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
    SEED_SHAPE_OPTIONS,
    TRAVERSAL_OPTIONS,
} from "./compare-options.js";
import { createSeedPad } from "./compare-seed-pad.js";
import { createSeedPreview } from "./compare-seed-preview.js";
import {
    createFilmstripView,
    type FilmstripLoadOptions,
    type FilmstripViewController,
} from "./compare-filmstrip-view.js";
import { createFilmstripTransport } from "./compare-transport.js";
import { paneSessionId, type FocusPaneServices } from "../pane/pane-core.js";
import type { FocusPaneHandle } from "./compare-focus-pane.js";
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
    MAX_ANALYSIS_STEPS,
    MAX_COMPARE_GRID_SIZE,
    MAX_COMPARE_SEED_LENGTH,
    MAX_WALL_GENERATIONS,
    MIN_COMPARE_GRID_SIZE,
    MIN_COMPARE_STEPS,
} from "./compare-limits.js";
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
import { createCompareExplainer, createComparisonHelp } from "./compare-explainer.js";
import {
    countLiveBits,
    normalizeSeedBits,
    projectSeedOntoFrameZero,
    reconstructSeedBits,
    toggleSeedBit,
} from "./compare-seed-bits.js";
import {
    isEditableShortcutTarget,
    isInteractiveShortcutTarget,
} from "./compare-shortcut-targets.js";
import { createCompareTilingPicker } from "./compare-tiling-picker.js";
import { createCompareTilingSelection } from "./compare-tiling-selection.js";
import { createCompareFilmstripPresentation } from "./compare-filmstrip-presentation.js";
import type { CompareConfigTab, CompareMenuCommand } from "./compare-menu-command.js";
import {
    createCompareWallHistory,
    createCompareWallSnapshot,
    type CompareWallHistoryEntry,
    type CompareWallHistoryOperation,
    type CompareWallSnapshot,
} from "./compare-wall-history.js";

const DEFAULT_SEED = "01100 11000 01000";
const STYLE_ELEMENT_ID = "compare-panel-styles";
const WAIT_FOR_WALL_UPDATE = "Wait for the wall update to finish";
const FAILED_UPDATE_MANAGEMENT_REASON = "Retry the failed update before editing this wall";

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

    // Rule remains the one authoritative, always-visible control. Seed source
    // stays canonical in Setup; the toolbar exposes a summary button that
    // opens and focuses that real editor rather than mirroring its value.
    const ruleSelect = el("select", {
        class: "compare-field compare-setup-value compare-setup-select",
        "aria-label": "Comparison rule",
        title: "Choose the comparison rule",
    });
    const seedInput = el("input", {
        class: "compare-field",
        type: "text",
        value: DEFAULT_SEED,
        maxlength: String(MAX_COMPARE_SEED_LENGTH),
        spellcheck: "false",
    });
    const traversalSelect = el(
        "select",
        { class: "compare-field" },
        TRAVERSAL_OPTIONS.map((option) =>
            el("option", { value: option.value, textContent: option.label }),
        ),
    );
    const wallGenerationsInput = el("input", {
        class: "compare-field",
        type: "number",
        value: "50",
        min: String(MIN_COMPARE_STEPS),
        max: String(MAX_WALL_GENERATIONS),
    });
    const analysisStepsInput = el("input", {
        class: "compare-field",
        type: "number",
        value: "50",
        min: String(MIN_COMPARE_STEPS),
        max: String(MAX_ANALYSIS_STEPS),
    });
    const gridInput = el("input", {
        class: "compare-field",
        type: "number",
        value: "16",
        min: String(MIN_COMPARE_GRID_SIZE),
        max: String(MAX_COMPARE_GRID_SIZE),
    });
    const shapeSelect = el(
        "select",
        {
            class: "compare-field compare-setup-value compare-setup-select",
            "aria-label": "Comparison seed",
            title: "Choose the shared seed",
        },
        SEED_SHAPE_OPTIONS.map((option) =>
            el("option", { value: option.value, textContent: option.label }),
        ),
    );

    // "" = bit-string seed (pad/preview); otherwise a named shape (Policy A).
    const isShapeMode = (): boolean => shapeSelect.value !== "";

    const seedPreview = createSeedPreview({
        backend: options.backend,
        getSeed: () => seedInput.value,
        getTraversal: () => traversalSelect.value,
        getGridSize: () =>
            clampNumber(gridInput.value, MIN_COMPARE_GRID_SIZE, MAX_COMPARE_GRID_SIZE, 16),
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
            clearWallHistory();
            seedInput.value = formatted;
            redrawPreview();
            updateSummary();
            scheduleWallRerun();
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
        onBeforeEdit: clearWallHistory,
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
    seedInput.addEventListener("input", () => {
        clearWallHistory();
        seedPad.syncFromSeed();
        redrawPreview();
        updateSummary();
        scheduleWallRerun();
    });
    traversalSelect.addEventListener("change", () => {
        clearWallHistory();
        refreshPreview();
        updateSummary();
        scheduleWallRerun();
    });
    wallGenerationsInput.addEventListener("input", () => {
        clearWallHistory();
        updateSummary();
        scheduleWallRerun();
    });
    wallGenerationsInput.addEventListener("change", () => {
        clearWallHistory();
        updateSummary();
        scheduleWallRerun();
    });
    analysisStepsInput.addEventListener("input", () => {
        updateSummary();
        if (analysisOverlay.isOpen()) {
            scheduleAnalysis();
        }
    });
    analysisStepsInput.addEventListener("change", () => {
        updateSummary();
        if (analysisOverlay.isOpen()) {
            scheduleAnalysis();
        }
    });
    gridInput.addEventListener("input", () => {
        clearWallHistory();
        updateSummary();
        scheduleWallRerun();
    });
    gridInput.addEventListener("change", () => {
        clearWallHistory();
        refreshPreview();
        updateSummary();
        scheduleWallRerun();
    });

    // "Run comparison" builds (or rebuilds) the live wall from the setup strip
    // and idle dock transport. The analytical table is a deeper workflow and
    // is named separately as "Run analysis".
    const runButton = el("button", { class: "compare-run compare-run-secondary", type: "button" }, [
        "Run analysis",
    ]);
    // Copy-link and configure collapse into compact dock icons rather than
    // labelled buttons competing with the transport.
    const copyRunButton = el(
        "button",
        {
            class: "compare-dock-icon",
            type: "button",
            title: "Copy a link that restores this compare run setup",
            "aria-label": "Copy run link",
        },
        [dockGlyph("⧉"), dockLabel("Copy link")],
    );
    const configButton = el(
        "button",
        {
            class: "compare-dock-icon",
            type: "button",
            title: "Configure the run",
            "aria-label": "Configure the run",
        },
        [dockGlyph("⚙"), dockLabel("Setup")],
    );
    const inspectorButton = el(
        "button",
        {
            class: "compare-dock-icon",
            type: "button",
            title: "Inspect the selected board",
            "aria-label": "Inspect selected board",
        },
        [dockGlyph("ⓘ"), dockLabel("Inspector")],
    );
    // Analysis is its own stage-wide surface (a dimmed overlay), not a cramped
    // inspector tail, so it gets a dock button beside the other surfaces.
    const analysisButton = el(
        "button",
        {
            class: "compare-dock-icon compare-analysis-open",
            type: "button",
            title: "Run a statistical analysis across the selected tilings",
            "aria-label": "Analyze the tilings",
        },
        [dockGlyph("📊"), dockLabel("Analysis")],
    );
    // One click from the wall to the searchable tiling checklist: opens the
    // config sheet with the Tilings disclosure expanded and search focused.
    const tilingsButton = el(
        "button",
        {
            class: "compare-dock-icon compare-tilings-open",
            type: "button",
            title: "Choose the tilings on the wall",
            "aria-label": "Choose tilings",
        },
        [dockGlyph("⊞"), dockLabel("Tilings")],
    );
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
    const editModeButton = el(
        "button",
        {
            class: "compare-dock-icon compare-edit-toggle",
            type: "button",
            title: "Edit the seed by painting boards",
            "aria-label": "Toggle edit mode",
            "aria-pressed": "false",
            disabled: true,
        },
        [dockGlyph("✎"), dockLabel("Edit seed")],
    );
    const statusLine = el("div", {
        class: "compare-status",
        role: "status",
        "aria-live": "polite",
    });
    const historySnackbarMessage = el("span", {
        class: "compare-history-message",
    });
    const historySnackbarAction = el("button", {
        class: "compare-history-action",
        type: "button",
        textContent: "Undo",
    });
    const historySnackbar = el(
        "div",
        {
            class: "compare-history-snackbar",
            role: "status",
            "aria-live": "polite",
            "aria-atomic": "true",
            hidden: true,
        },
        [historySnackbarMessage, historySnackbarAction],
    );
    const setupTilingsValue = el("strong", {
        class: "compare-setup-value",
        textContent: "Loading",
        title: "Loading",
    });
    const setupSeedValue = el("strong", {
        class: "compare-setup-value",
        textContent: "Bits",
        title: "Bits",
    });
    const setupState = el("span", {
        class: "compare-setup-state",
        role: "status",
        "aria-live": "polite",
        textContent: "Not run",
    });
    const setupRunButton = el(
        "button",
        {
            class: "compare-run compare-setup-run",
            type: "button",
            title: "Run every selected tiling on a shared clock",
        },
        ["Run comparison"],
    );
    const setupSeedItem = el(
        "button",
        {
            class: "compare-setup-item compare-setup-action compare-seed-summary",
            type: "button",
            title: "Edit the shared seed",
            "aria-label": "Edit comparison seed",
        },
        [
            el("span", { class: "compare-setup-label", textContent: "Seed" }),
            el("span", { class: "compare-setup-action-row" }, [
                setupSeedValue,
                el("span", { class: "compare-setup-action-text", textContent: "Edit" }),
            ]),
        ],
    );
    const setupTilingsItem = el(
        "button",
        {
            class: "compare-setup-item compare-setup-action",
            type: "button",
            title: "Choose the tilings on the wall",
            "aria-label": "Choose tilings on the wall",
        },
        [
            el("span", { class: "compare-setup-label", textContent: "Tilings" }),
            el("span", { class: "compare-setup-action-row" }, [
                setupTilingsValue,
                el("span", { class: "compare-setup-action-text", textContent: "Edit" }),
            ]),
        ],
    );
    const setupStrip = el(
        "section",
        { class: "compare-setup-strip", "aria-label": "Comparison setup" },
        [
            setupSeedItem,
            setupItem("Rule", ruleSelect),
            setupTilingsItem,
            el("div", { class: "compare-setup-commit" }, [setupState, setupRunButton]),
        ],
    );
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
    const wallHistory = createCompareWallHistory({ limit: 20 });
    let historyEpoch = 0;
    let historyRestoreRevision = 0;
    let historyRestoring = false;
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
            clearWallHistory();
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
            scheduled.kind === "filmstrip" ? wallConfigProblem() : analysisConfigProblem(),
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
    // Live forks are per-board (keyed by geometry) and outlive a focus change:
    // a forked board keeps running as a live tile in the gallery, and speaker
    // view of it is just this same pane shown at hero size (see the
    // `:not(.is-hero)` compact styling in compare-panel.css).
    const forkedBoards = new Map<string, FocusPaneHandle>();
    function syncWorkspaceForks(): void {
        workspaceStore.update((state) => ({
            ...state,
            forkedBoards: [...forkedBoards.keys()],
        }));
    }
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
        clearWallHistory();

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
        disposeForkedBoard(geometry);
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
            recordWallHistory({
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

    function removeSelectedBoard(): void {
        const geometry = selectedBoardGeometry();
        if (!geometry) {
            statusLine.textContent = "Select a tiling before removing it.";
            return;
        }
        const restoreActionFocus = document.activeElement === inspectorRemoveButton;
        removeBoardFromWall(geometry);
        if (restoreActionFocus && !inspectorRemoveButton.disabled) {
            inspectorRemoveButton.focus({ preventScroll: true });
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
                epoch: historyEpoch,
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
                epoch: historyEpoch,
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
        clearWallHistory();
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

    function disposeForkedBoard(geometry: string): void {
        const pane = forkedBoards.get(geometry);
        if (!pane) {
            return;
        }
        forkedBoards.delete(geometry);
        syncWorkspaceForks();
        pane.dispose();
        filmstripView?.setBoardOverlay(geometry, null);
    }

    /**
     * A live fork runs on its own clock, so wall playback visibly skips that
     * board. The first time the shared clock moves while a fork is active,
     * say so — otherwise the forked board just looks stuck.
     */
    let forkClockNoteShown = false;
    function noteDetachedForksOnClockMove(): void {
        if (forkedBoards.size === 0) {
            forkClockNoteShown = false;
            return;
        }
        if (forkClockNoteShown) {
            return;
        }
        forkClockNoteShown = true;
        const names = [...forkedBoards.keys()]
            .map(
                (geometry) =>
                    allTilings.find((tiling) => tiling.geometry === geometry)?.label ?? geometry,
            )
            .join(", ");
        statusLine.textContent =
            `${names} is live-forked and runs on its own clock, so wall playback skips it — ` +
            "use the Run on its chip, or ▶ Run wall from here / Discard to rejoin.";
    }

    function disposeAllForkedBoards(): void {
        for (const geometry of [...forkedBoards.keys()]) {
            disposeForkedBoard(geometry);
        }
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

    function showHistorySnackbar(message: string, action: "undo" | "redo"): void {
        historySnackbarMessage.textContent = message;
        historySnackbarAction.textContent = action === "undo" ? "Undo" : "Redo";
        historySnackbarAction.dataset.historyAction = action;
        historySnackbarAction.disabled = false;
        historySnackbar.hidden = false;
    }

    function clearWallHistory(): void {
        historyEpoch += 1;
        if (historyRestoring) {
            historyRestoreRevision += 1;
            historyRestoring = false;
            filmstripView?.detachPlayer();
            setRunning(false);
        }
        wallHistory.clear();
        historySnackbar.hidden = true;
        historySnackbarAction.disabled = false;
        delete historySnackbarAction.dataset.historyAction;
    }

    function recordWallHistory(entry: CompareWallHistoryEntry): void {
        wallHistory.record(entry);
        showHistorySnackbar(`${entry.label}.`, "undo");
    }

    function writeRunConfigControls(config: CompareRunConfig): void {
        seedInput.value = config.seed;
        seedPad.syncFromSeed();
        if (selectHasValue(ruleSelect, config.rule)) {
            ruleSelect.value = config.rule;
        }
        if (selectHasValue(traversalSelect, config.traversal)) {
            traversalSelect.value = config.traversal;
        }
        wallGenerationsInput.value = String(config.frames);
        gridInput.value = String(config.grid_size);
        shapeSelect.value =
            config.pattern && selectHasValue(shapeSelect, config.pattern) ? config.pattern : "";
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

    async function restoreWallSnapshot(snapshot: CompareWallSnapshot): Promise<boolean> {
        const revision = ++historyRestoreRevision;
        historyRestoring = true;
        historySnackbarAction.disabled = true;
        workspaceScheduler.cancel(() => true);
        operationCoordinator.invalidate();
        filmstripView?.closeTilingPicker();
        filmstripTransport.pause();
        disposeAllForkedBoards();
        clearFailedWallUpdate();
        setRunning(true);
        statusLine.textContent = "Restoring wall history…";

        writeRunConfigControls(snapshot.configuration);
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

        try {
            await loadFilmstrip(snapshot.filmstrip, {
                initialFrame: snapshot.frameIndex,
                autoplay: snapshot.playing,
            });
            if (disposed || revision !== historyRestoreRevision) {
                return false;
            }
            filmstripView?.setSelectedBoard(snapshot.selectedBoard);
            filmstripView?.focus(snapshot.focusedBoard);
            stageMain.classList.toggle("is-speaker", snapshot.focusedBoard !== null);
            updateStageCaption(snapshot.configuration);
            updateSummary();
            statusLine.textContent = filmstripReadyStatus(snapshot.playing);
            return true;
        } finally {
            if (revision === historyRestoreRevision) {
                historyRestoring = false;
                setRunning(false);
                historySnackbarAction.disabled = false;
            }
        }
    }

    async function undoWallHistory(): Promise<void> {
        if (historyRestoring) {
            return;
        }
        const entry = wallHistory.undo();
        if (!entry) {
            return;
        }
        if (await restoreWallSnapshot(entry.before)) {
            showHistorySnackbar(`Undid ${entry.label.toLowerCase()}.`, "redo");
        } else {
            wallHistory.redo();
        }
    }

    async function redoWallHistory(): Promise<void> {
        if (historyRestoring) {
            return;
        }
        const entry = wallHistory.redo();
        if (!entry) {
            return;
        }
        if (await restoreWallSnapshot(entry.after)) {
            showHistorySnackbar(`Redid ${entry.label.toLowerCase()}.`, "undo");
        } else {
            wallHistory.undo();
        }
    }

    function reportFocusPaneError(error: unknown): void {
        statusLine.textContent = `Fork failed: ${error instanceof Error ? error.message : String(error)}`;
    }

    function disposeDetachedBackend(backend: SimulationBackend): void {
        void Promise.resolve(backend.dispose()).catch(reportFocusPaneError);
    }

    /**
     * Fork a board live at a given frame. An already-forked board is left
     * alone: the pane's own chip, Discard, is the way to undo a fork.
     */
    async function forkBoardLive(geometry: string, frameIndex: number): Promise<void> {
        const filmstrip = workspaceStore.getState().results.filmstrip;
        if (!filmstripView || !filmstrip || forkedBoards.has(geometry)) {
            return;
        }
        const tiling = filmstrip.tilings.find((candidate) => candidate.geometry === geometry);
        if (!tiling) {
            return;
        }
        const pattern = buildFilmstripFramePattern(filmstrip, tiling, frameIndex);
        if (!pattern) {
            statusLine.textContent = "This generation cannot be forked.";
            return;
        }
        const services = options.focusPaneServices;
        const liveForks = services?.liveForks;
        if (!liveForks || liveForks.kind === "fallback") {
            void openResultPattern(pattern);
            return;
        }
        if (liveForks.maxConcurrent !== undefined && forkedBoards.size >= liveForks.maxConcurrent) {
            statusLine.textContent = `Only ${liveForks.maxConcurrent} live forks at a time here — discard one first.`;
            return;
        }
        let backend: SimulationBackend | null = null;
        try {
            backend = liveForks.backendFactory(
                paneSessionId(liveForks.baseSessionId, `focus-${geometry}`),
            );
            const { mountFocusPane } = await import("./compare-focus-pane.js");

            // Re-read the wall: an update may have replaced it while the pane
            // modules loaded, and a fork must not attach to a vanished board.
            const latestWall = workspaceStore.getState().results.filmstrip;
            if (
                !filmstripView ||
                forkedBoards.has(geometry) ||
                !latestWall?.tilings.some((candidate) => candidate.geometry === geometry)
            ) {
                disposeDetachedBackend(backend);
                backend = null;
                return;
            }

            let nextPane: FocusPaneHandle | null = null;
            nextPane = mountFocusPane({
                // Display-only: the chip and canvas aria name the board.
                geometry: tiling.label || tiling.geometry,
                frameIndex,
                pattern,
                backend,
                bootstrapData: options.bootstrapData,
                createGridView: services.createGridView,
                buildEditorToolCells: services.buildEditorToolCells,
                ...(services.resolveCellSize ? { resolveCellSize: services.resolveCellSize } : {}),
                onRunWallFromHere: (cellsById) => adoptForkStateAsSeed(geometry, cellsById),
                onDiscard: () => {
                    if (forkedBoards.get(geometry) === nextPane) {
                        forkedBoards.delete(geometry);
                        // The store's forkedBoards change refreshes the summary
                        // through its subscription.
                        syncWorkspaceForks();
                    }
                    filmstripView?.setBoardOverlay(geometry, null);
                },
                onError: reportFocusPaneError,
            });
            backend = null;

            if (!filmstripView.setBoardOverlay(geometry, nextPane.element)) {
                nextPane.dispose();
                return;
            }
            forkedBoards.set(geometry, nextPane);
            syncWorkspaceForks();
        } catch (error) {
            if (backend) {
                disposeDetachedBackend(backend);
            }
            reportFocusPaneError(error);
        }
    }

    async function forkFocusedBoardLive(): Promise<void> {
        const geometry = selectedBoardGeometry();
        if (!filmstripView || !geometry) {
            return;
        }
        await forkBoardLive(geometry, filmstripView.currentFrameIndex());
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

    // The inspector toolbelt acts on the selected board: return from focus,
    // open the current frame in the Lab, or edit it live when the host supports it.
    const heroBackButton = el(
        "button",
        {
            class: "compare-hero-tool compare-hero-back",
            type: "button",
            title: "Back to the wall",
            "aria-label": "Back to the wall",
        },
        ["Back to wall"],
    );
    const heroOpenLabButton = el(
        "button",
        {
            class: "compare-hero-tool compare-hero-open-lab",
            type: "button",
            title: "Open this generation in the Lab",
            "aria-label": "Open this generation in the Lab",
        },
        ["Open in Lab"],
    );
    const heroForkButton = el(
        "button",
        {
            class: "compare-hero-tool compare-hero-fork",
            type: "button",
            title: "Fork this generation into a live, editable board on the wall",
        },
        ["Edit live"],
    );
    const inspectorReplaceButton = el(
        "button",
        {
            class: "compare-hero-tool compare-inspector-replace",
            type: "button",
            title: "Replace the selected board",
        },
        ["Replace selected"],
    );
    const inspectorRemoveButton = el(
        "button",
        {
            class: "compare-hero-tool compare-inspector-remove",
            type: "button",
            title: "Remove the selected board",
        },
        ["Remove selected"],
    );
    const heroTargetContext = el("span", {
        class: "compare-hero-target-context",
        "aria-live": "polite",
        "aria-atomic": "true",
        hidden: true,
    });
    function heroActionGroup(name: string, children: Array<Node | string>): HTMLElement {
        return el(
            "div",
            {
                class: `compare-hero-tool-group compare-hero-tool-group-${name.toLowerCase()}`,
                role: "group",
                "aria-label": `${name} actions`,
            },
            [
                el("span", {
                    class: "compare-hero-tool-group-label",
                    textContent: name,
                    "aria-hidden": "true",
                }),
                ...children,
            ],
        );
    }
    copyRunButton.classList.add("compare-hero-tool");
    const heroToolbelt = el(
        "div",
        {
            class: "compare-hero-toolbelt",
            role: "group",
            "aria-label": "Selected tiling actions",
        },
        [
            heroTargetContext,
            heroActionGroup("Navigate", [heroBackButton, heroOpenLabButton]),
            heroActionGroup("Edit", [
                ...(focusLiveEnabled ? [heroForkButton] : []),
                inspectorReplaceButton,
            ]),
            heroActionGroup("Share", [copyRunButton]),
            heroActionGroup("Remove", [inspectorRemoveButton]),
        ],
    );
    // The toolbelt is reparented into the selected hero in speaker view.
    // Own its pointer events so no action bubbles into the board tile's
    // click-to-return-to-gallery behavior.
    heroToolbelt.addEventListener("click", (event) => event.stopPropagation());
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
        clearWallHistory();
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
        heroToolbelt,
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
    const wallWorkspace = el("div", { class: "compare-wall-workspace" }, [setupStrip, boardWall]);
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
        historySnackbar,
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

    function labeledField(label: string, field: HTMLElement): HTMLLabelElement {
        return el("label", { class: "compare-label" }, [el("span", { textContent: label }), field]);
    }

    function setupItem(label: string, value: HTMLElement): HTMLElement {
        return el("div", { class: "compare-setup-item compare-setup-status" }, [
            el("span", { class: "compare-setup-label", textContent: label }),
            value,
        ]);
    }

    function dockGlyph(text: string): HTMLElement {
        return el("span", {
            class: "compare-dock-glyph",
            "aria-hidden": "true",
            textContent: text,
        });
    }

    function dockLabel(text: string): HTMLElement {
        return el("span", { class: "compare-dock-label", textContent: text });
    }

    /** Redraw the checklist for the current rule and selection. */
    function renderTilingChecklist(): void {
        pruneSelectionForSelectedRule();
        tilingPicker.render();
        updateSummary();
    }

    function updateSummary(): void {
        tilingPicker.refreshSummary();
        const wallProblem = wallConfigProblem();
        const analysisProblem = analysisConfigProblem();
        const { results, operation } = workspaceStore.getState();
        const running = operation.executing;
        const canAnalyze = !running && selection.size > 0 && analysisProblem === null;
        const canPlay = !running && selection.size >= MIN_WALL_TILINGS && wallProblem === null;
        const current = wallProblem === null && isFilmstripCurrent();
        const wallFilmstrip = results.filmstrip;
        const stale = wallFilmstrip !== null && !current && selection.size >= MIN_WALL_TILINGS;
        const failedFilmstrip = operation.status === "failed" && operation.kind === "filmstrip";
        const failedAnalysis = operation.status === "failed" && operation.kind === "analysis";
        // Queued but not yet executing: debouncing, or launched without an
        // open request bracket (cache hits never open one).
        const queued =
            operation.status === "pending" || (operation.status === "updating" && !running);
        const pendingFilmstrip = queued && operation.kind === "filmstrip";
        const pendingAnalysis = queued && operation.kind === "analysis";
        const filmstripRunning = running && operation.kind === "filmstrip";
        const actionVerb = wallFilmstrip ? "Update" : "Run";
        runButton.disabled = !canAnalyze;
        runButton.textContent = failedAnalysis
            ? "Retry analysis"
            : pendingAnalysis
              ? "Run now"
              : running
                ? "Running…"
                : "Run analysis";
        runButton.title = running
            ? WAIT_FOR_WALL_UPDATE
            : (analysisProblem ?? "Run the selected tilings as a longer statistical analysis");
        setupRunButton.disabled = !canPlay || current;
        setupRunButton.classList.toggle("is-current", current && !running);
        setupRunButton.classList.toggle("is-stale", stale && !running);
        setupRunButton.textContent = failedFilmstrip
            ? `Retry ${actionVerb.toLowerCase()}`
            : pendingFilmstrip
              ? `${actionVerb} now`
              : filmstripRunning
                ? wallFilmstrip
                    ? "Updating…"
                    : "Running…"
                : wallProblem
                  ? "Check setup"
                  : current
                    ? "Up to date"
                    : stale
                      ? "Update comparison"
                      : "Run comparison";
        const stateText = wallProblem
            ? "Needs attention"
            : failedFilmstrip
              ? `${actionVerb} failed`
              : pendingFilmstrip
                ? `${actionVerb} queued`
                : filmstripRunning
                  ? wallFilmstrip
                      ? "Updating"
                      : "Running"
                  : current
                    ? "Current"
                    : stale
                      ? "Changes pending"
                      : "Not run";
        setupState.textContent = stateText;
        setupState.classList.toggle("is-current", current && !running);
        setupState.classList.toggle("is-stale", stale && !running);
        setupState.classList.toggle(
            "is-error",
            wallProblem !== null || (failedFilmstrip && !running),
        );
        setupStrip.dataset.state = current
            ? "current"
            : stale
              ? "stale"
              : wallProblem
                ? "invalid"
                : "not-run";
        const playTitle = (() => {
            if (running) {
                return WAIT_FOR_WALL_UPDATE;
            }
            if (wallProblem) {
                return wallProblem;
            }
            if (selection.size < MIN_WALL_TILINGS) {
                return "Select at least two tilings to run a comparison";
            }
            if (current) {
                return "The wall already matches this setup";
            }
            if (stale) {
                return "Update the wall with the changed setup";
            }
            return "Run every selected tiling on a shared clock";
        })();
        setupRunButton.title = playTitle;
        // The dock's idle play button shares the same gate as the Configure one.
        filmstripTransport.setIdleRunEnabled(canPlay);
        copyRunButton.disabled = running || selection.size === 0 || wallProblem !== null;
        // Already-forked hero: Discard (in the pane's own chip) is the way to
        // undo it, so the toolbelt's fork button hides rather than offering a
        // confusing second fork.
        const inspectedGeometry = selectedBoardGeometry();
        filmstripView?.setSelectedBoard(inspectedGeometry);
        heroForkButton.hidden = inspectedGeometry !== null && forkedBoards.has(inspectedGeometry);
        heroForkButton.disabled = running;
        heroOpenLabButton.disabled = running || inspectedGeometry === null;
        heroBackButton.disabled = workspaceStore.getState().focusedBoard === null;
        inspectorButton.disabled = wallFilmstrip === null;
        const inspectedLabel =
            wallFilmstrip?.tilings.find((tiling) => tiling.geometry === inspectedGeometry)?.label ??
            inspectedGeometry;
        heroTargetContext.hidden = inspectedGeometry === null;
        heroTargetContext.textContent = inspectedLabel ? `Selected: ${inspectedLabel}` : "";
        inspectorReplaceButton.disabled =
            running || operation.wallUpdateFailed || inspectedGeometry === null;
        inspectorReplaceButton.setAttribute(
            "aria-label",
            inspectedLabel ? `Replace selected ${inspectedLabel}` : "Replace selected tiling",
        );
        inspectorReplaceButton.title = running
            ? WAIT_FOR_WALL_UPDATE
            : operation.wallUpdateFailed
              ? FAILED_UPDATE_MANAGEMENT_REASON
              : inspectedLabel
                ? `Replace selected ${inspectedLabel}`
                : "Select a tiling to replace";
        const canRemoveSelected =
            !running &&
            !operation.wallUpdateFailed &&
            inspectedGeometry !== null &&
            (wallFilmstrip?.tilings.length ?? 0) > MIN_WALL_TILINGS;
        inspectorRemoveButton.disabled = !canRemoveSelected;
        inspectorRemoveButton.setAttribute(
            "aria-label",
            inspectedLabel
                ? `Remove selected ${inspectedLabel} from the wall`
                : "Remove selected tiling",
        );
        inspectorRemoveButton.title = canRemoveSelected
            ? `Remove selected ${inspectedLabel} from the wall`
            : inspectedGeometry === null
              ? "Select a tiling to remove"
              : (wallFilmstrip?.tilings.length ?? 0) <= MIN_WALL_TILINGS
                ? "Keep at least two tilings on the wall"
                : operation.wallUpdateFailed
                  ? FAILED_UPDATE_MANAGEMENT_REASON
                  : WAIT_FOR_WALL_UPDATE;
        // Painting needs boards on the stage; the toggle waits for a run.
        editModeButton.disabled = running || !wallFilmstrip;
        editModeButton.title = running ? WAIT_FOR_WALL_UPDATE : "Edit the seed by painting boards";
        updateSetupSummary();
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
        const tilingLabel = `${selection.size} selected`;
        setupSeedValue.textContent = seedLabel;
        setupSeedValue.title = isShapeMode()
            ? `Named seed: ${selectedSeedLabel}`
            : `${liveCells} live cells across ${bits.length} bits`;
        setupTilingsValue.textContent = tilingLabel;
        ruleSelect.title = ruleLabel;
        setupTilingsValue.title = tilingPicker.summaryText();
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

    function integerRangeProblem(
        field: HTMLInputElement,
        label: string,
        minimum: number,
        maximum: number,
    ): string | null {
        const value = Number(field.value);
        if (!Number.isInteger(value) || value < minimum || value > maximum) {
            return `${label} must be an integer from ${minimum} to ${maximum}.`;
        }
        return null;
    }

    function sharedConfigProblem(): string | null {
        if (!isShapeMode()) {
            if (seedInput.value.trim().length === 0) {
                return "Enter a bit seed or choose a named seed shape.";
            }
            if (seedInput.value.length > MAX_COMPARE_SEED_LENGTH) {
                return `Bit seeds can contain at most ${MAX_COMPARE_SEED_LENGTH} characters.`;
            }
        }
        return integerRangeProblem(
            gridInput,
            "Grid size",
            MIN_COMPARE_GRID_SIZE,
            MAX_COMPARE_GRID_SIZE,
        );
    }

    function wallConfigProblem(): string | null {
        return (
            sharedConfigProblem() ??
            integerRangeProblem(
                wallGenerationsInput,
                "Wall generations",
                MIN_COMPARE_STEPS,
                MAX_WALL_GENERATIONS,
            )
        );
    }

    function analysisConfigProblem(): string | null {
        return (
            sharedConfigProblem() ??
            integerRangeProblem(
                analysisStepsInput,
                "Analysis steps",
                MIN_COMPARE_STEPS,
                MAX_ANALYSIS_STEPS,
            )
        );
    }

    function currentRunConfig(): CompareRunConfig {
        const config: CompareRunConfig = {
            seed: seedInput.value,
            rule: selectedRuleName(),
            traversal: traversalSelect.value,
            frames: clampNumber(
                wallGenerationsInput.value,
                MIN_COMPARE_STEPS,
                MAX_WALL_GENERATIONS,
                50,
            ),
            grid_size: clampNumber(
                gridInput.value,
                MIN_COMPARE_GRID_SIZE,
                MAX_COMPARE_GRID_SIZE,
                16,
            ),
            geometries: selection.geometries(),
        };
        if (isShapeMode()) {
            config.pattern = shapeSelect.value;
        }
        return config;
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
            clearWallHistory();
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

    function selectHasValue(select: HTMLSelectElement, value: string): boolean {
        return [...select.options].some((option) => option.value === value);
    }

    function syncShapeMode(): void {
        const shapeMode = isShapeMode();
        seedWorkspace.classList.toggle("is-shape-mode", shapeMode);
        seedPadBlock.style.display = shapeMode ? "none" : "";
        seedInput.disabled = shapeMode;
        updateSetupSummary();
    }

    async function applyRunConfig(config: CompareRunConfig): Promise<void> {
        clearWallHistory();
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
        writeRunConfigControls(config);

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
        disposeAllForkedBoards();
        filmstripView?.detachPlayer();
        setWallLoading(null);
        updateSummary();
        const configProblem = wallConfigProblem();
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
        const request: CompareRequest = {
            seed: seedInput.value,
            rule: selectedRuleName(),
            traversal: traversalSelect.value,
            steps: clampNumber(analysisStepsInput.value, MIN_COMPARE_STEPS, MAX_ANALYSIS_STEPS, 50),
            grid_size: clampNumber(
                gridInput.value,
                MIN_COMPARE_GRID_SIZE,
                MAX_COMPARE_GRID_SIZE,
                16,
            ),
            geometries: selection.geometries(),
            include_states: true,
            ...(isShapeMode() ? { pattern: shapeSelect.value } : {}),
        };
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
                noteDetachedForksOnClockMove();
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
        view.setHeroToolbelt(heroToolbelt);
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
        disposeAllForkedBoards();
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
            if (runOptions.historyIntent && runOptions.historyIntent.epoch === historyEpoch) {
                const after = captureWallSnapshot();
                if (after) {
                    recordWallHistory({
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
    historySnackbarAction.addEventListener("click", () => {
        if (historySnackbarAction.dataset.historyAction === "redo") {
            void redoWallHistory();
        } else {
            void undoWallHistory();
        }
    });
    retryWallUpdateButton.addEventListener("click", () => void workspaceScheduler.retry());
    setupRunButton.addEventListener("click", () => {
        if (isFilmstripCurrent()) {
            statusLine.textContent = "The comparison is already up to date.";
            updateSummary();
            return;
        }
        void runFilmstrip();
    });
    heroOpenLabButton.addEventListener("click", openFocusedBoardInLab);
    heroForkButton.addEventListener("click", () => void forkFocusedBoardLive());
    heroBackButton.addEventListener("click", () => filmstripView?.focus(null));
    inspectorReplaceButton.addEventListener("click", () => {
        const geometry = selectedBoardGeometry();
        const pickerAnchor =
            heroToolbelt.closest<HTMLElement>(".compare-filmstrip-board") ?? inspectorBody;
        if (!geometry || !filmstripView?.openReplacePicker(geometry, pickerAnchor)) {
            statusLine.textContent = "Select a tiling before replacing it.";
        }
    });
    inspectorRemoveButton.addEventListener("click", removeSelectedBoard);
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
    setupSeedItem.addEventListener("click", openSeedSheet);
    setupTilingsItem.addEventListener("click", openTilingsSheet);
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
            disposeAllForkedBoards();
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
        handleHistoryKey(event: KeyboardEvent): boolean {
            if (
                event.defaultPrevented ||
                event.altKey ||
                !(event.ctrlKey || event.metaKey) ||
                isEditableShortcutTarget(event.target)
            ) {
                return false;
            }
            const key = event.key.toLowerCase();
            const historyState = wallHistory.getState();
            if (key === "z" && event.shiftKey) {
                if (!historyState.canRedo || historyRestoring) {
                    return false;
                }
                void redoWallHistory();
                return true;
            }
            if (key === "z") {
                if (!historyState.canUndo || historyRestoring) {
                    return false;
                }
                void undoWallHistory();
                return true;
            }
            if (key === "y") {
                if (!historyState.canRedo || historyRestoring) {
                    return false;
                }
                void redoWallHistory();
                return true;
            }
            return false;
        },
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
            disposeAllForkedBoards();
            seedPad.dispose();
            seedPreview.dispose();
            disposeResultView();
            filmstripView?.dispose();
        },
    };
}

function clampNumber(raw: string, low: number, high: number, fallback: number): number {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
        return fallback;
    }
    return Math.min(high, Math.max(low, parsed));
}
