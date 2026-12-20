/**
 * Live forks on the wall: boards detached from the shared clock into their own
 * editable session. They are keyed by geometry and outlive a focus change, so a
 * forked board keeps running as a live tile in the gallery, and speaker view of
 * it is the same pane at hero size.
 */

import { paneSessionId, type FocusPaneServices } from "../pane/pane-core.js";
import type { SimulationBackend } from "../types/controller.js";
import type { AppBootstrapData, PatternPayload, SeedFilmstripResult } from "../types/domain.js";
import type { FilmstripViewController } from "./compare-filmstrip-view.js";
import type { FocusPaneHandle } from "./compare-focus-pane.js";
import { buildFilmstripFramePattern } from "./compare-patterns.js";

export interface CompareWallForksOptions {
    services: FocusPaneServices | undefined;
    bootstrapData: AppBootstrapData;
    getFilmstrip(): SeedFilmstripResult | null;
    getView(): FilmstripViewController | null;
    /** Where a fork goes on hosts that cannot run one on the wall. */
    openInLab(pattern: PatternPayload): void;
    /** Make a fork's current cells the shared seed and re-run every board. */
    onRunWallFromHere(geometry: string, cellsById: Record<string, number>): void;
    onForksChange(geometries: string[]): void;
    showStatus(message: string): void;
}

export interface CompareWallForks {
    has(geometry: string): boolean;
    /** Fork a board at a generation; an already-forked board is left alone. */
    fork(geometry: string, frameIndex: number): Promise<void>;
    discard(geometry: string): void;
    discardAll(): void;
    /** Say once why forked boards sit out when the shared clock moves. */
    noteClockMove(): void;
}

export function createCompareWallForks(options: CompareWallForksOptions): CompareWallForks {
    const { services, showStatus } = options;
    const panes = new Map<string, { pane: FocusPaneHandle; label: string }>();
    let clockNoteShown = false;

    function publish(): void {
        options.onForksChange([...panes.keys()]);
    }

    function reportError(error: unknown): void {
        showStatus(`Fork failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    function disposeUnusedBackend(backend: SimulationBackend): void {
        void Promise.resolve(backend.dispose()).catch(reportError);
    }

    function findTiling(geometry: string) {
        return options.getFilmstrip()?.tilings.find((tiling) => tiling.geometry === geometry);
    }

    async function fork(geometry: string, frameIndex: number): Promise<void> {
        const filmstrip = options.getFilmstrip();
        const tiling = findTiling(geometry);
        if (!options.getView() || !filmstrip || !tiling || panes.has(geometry)) {
            return;
        }
        const pattern = buildFilmstripFramePattern(filmstrip, tiling, frameIndex);
        if (!pattern) {
            showStatus("This generation cannot be forked.");
            return;
        }
        const liveForks = services?.liveForks;
        if (!liveForks || liveForks.kind === "fallback") {
            options.openInLab(pattern);
            return;
        }
        if (liveForks.maxConcurrent !== undefined && panes.size >= liveForks.maxConcurrent) {
            showStatus(
                `Only ${liveForks.maxConcurrent} live forks at a time here — discard one first.`,
            );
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
            const view = options.getView();
            if (!view || panes.has(geometry) || !findTiling(geometry)) {
                disposeUnusedBackend(backend);
                return;
            }

            const label = tiling.label || tiling.geometry;
            const pane = mountFocusPane({
                // Display-only: the chip and canvas aria name the board.
                geometry: label,
                frameIndex,
                pattern,
                backend,
                bootstrapData: options.bootstrapData,
                createGridView: services.createGridView,
                buildEditorToolCells: services.buildEditorToolCells,
                ...(services.resolveCellSize ? { resolveCellSize: services.resolveCellSize } : {}),
                onRunWallFromHere: (cellsById) => options.onRunWallFromHere(geometry, cellsById),
                onDiscard: () => {
                    if (panes.get(geometry)?.pane === pane) {
                        panes.delete(geometry);
                        publish();
                    }
                    options.getView()?.setBoardOverlay(geometry, null);
                },
                onError: reportError,
            });
            // The pane owns its session from here on.
            backend = null;

            if (!view.setBoardOverlay(geometry, pane.element)) {
                pane.dispose();
                return;
            }
            panes.set(geometry, { pane, label });
            publish();
        } catch (error) {
            if (backend) {
                disposeUnusedBackend(backend);
            }
            reportError(error);
        }
    }

    function discard(geometry: string): void {
        const entry = panes.get(geometry);
        if (!entry) {
            return;
        }
        panes.delete(geometry);
        publish();
        entry.pane.dispose();
        options.getView()?.setBoardOverlay(geometry, null);
    }

    return {
        has: (geometry) => panes.has(geometry),
        fork,
        discard,
        discardAll(): void {
            [...panes.keys()].forEach(discard);
        },
        noteClockMove(): void {
            if (panes.size === 0) {
                clockNoteShown = false;
                return;
            }
            if (clockNoteShown) {
                return;
            }
            clockNoteShown = true;
            const names = [...panes.values()].map(({ label }) => label).join(", ");
            showStatus(
                `${names} is live-forked and runs on its own clock, so wall playback skips it — ` +
                    "use the Run on its chip, or ▶ Run wall from here / Discard to rejoin.",
            );
        },
    };
}
