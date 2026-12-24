/**
 * The presentational surface for the comparison wall. It fills the shared
 * shell's content slot (the static header and its route switcher
 * belong to the shell, not to this module) and delegates all of the actual
 * panel UI and behaviour to `createComparePanelContent`. The workspace router
 * shows and hides it; this surface renders no trigger of its own.
 *
 * The wall is the page, not a dialog. Escape peels back one in-page layer (an
 * open menu, then the config sheet, then speaker view) but never leaves the
 * wall; Space and the arrow keys drive the docked filmstrip transport.
 */

import type { AppBootstrapData } from "../types/domain.js";
import type { SimulationBackend } from "../types/backend.js";
import type { CompareRunConfig } from "./compare-run-link.js";
import type { CompareMenuCommand } from "./compare-menu-command.js";
import type { OpenedPattern } from "./compare-opened-pattern.js";
import {
    createComparePanelContent,
    ensureComparePanelStyles,
    type ApplyRunOptions,
    type ComparePanelContentHandle,
} from "./compare-panel-content.js";

interface MountComparePanelOptions {
    backend: SimulationBackend;
    bootstrapData: AppBootstrapData;
    host?: HTMLElement;
    /** Show the wall immediately after mounting (e.g. right after a lazy load). */
    openOnMount?: boolean;
    /** The address changed between the whole wall and an enlarged board. */
    onRouteChange?: () => void;
}

export interface ComparePanelHandle {
    open(): void;
    close(): void;
    isOpen(): boolean;
    applyRunConfig(config: CompareRunConfig, options?: ApplyRunOptions): Promise<void>;
    /** Show the pattern in the address; resolves to the reason when the wall cannot. */
    openSharedPattern(pattern: OpenedPattern): Promise<string | null>;
    /** Enlarge the board the address names, or show the whole wall. */
    followAddress(): void;
    runFeaturedDemo(config: CompareRunConfig, options?: { paused?: boolean }): Promise<void>;
    runDefaultFilmstrip(config: CompareRunConfig): Promise<void>;
    /** Put back the wall this tab showed before a refresh; false when there is none. */
    restoreSession(): Promise<boolean>;
    reportRunLinkError(message: string): void;
    executeMenuCommand(command: CompareMenuCommand): void;
    dispose(): void;
}

type ElementAttrs = Record<string, string | number | boolean | null | undefined>;

function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    attrs: ElementAttrs = {},
    children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
        if (value === undefined || value === null || value === false) {
            continue;
        }
        if (key === "textContent" || key === "text") {
            node.textContent = String(value);
            continue;
        }
        node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of children) {
        node.append(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
}

export function mountComparePanel(options: MountComparePanelOptions): ComparePanelHandle {
    ensureComparePanelStyles();
    const host = options.host ?? document.body;
    let lastFocus: HTMLElement | null = null;

    const content: ComparePanelContentHandle = createComparePanelContent({
        backend: options.backend,
        bootstrapData: options.bootstrapData,
        ...(options.onRouteChange ? { onRouteChange: options.onRouteChange } : {}),
    });

    const wallPage = el(
        "div",
        {
            class: "wall-page",
            role: "region",
            "aria-label": "Comparison wall",
            tabindex: "-1",
            hidden: true,
        },
        [content.element],
    );

    host.append(wallPage);

    function open(): void {
        if (!wallPage.hidden) {
            return;
        }
        lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        wallPage.hidden = false;
        content.activate();
        wallPage.focus();
    }

    function close(): void {
        if (wallPage.hidden) {
            return;
        }
        content.deactivate();
        wallPage.hidden = true;
        lastFocus?.focus();
    }

    function onKeydown(event: KeyboardEvent): void {
        if (wallPage.hidden || !wallPage.isConnected) {
            return;
        }
        if (content.handleHistoryKey(event)) {
            event.preventDefault();
            return;
        }
        if (event.key === "Escape") {
            // Escape peels back one in-page layer at a time: an open action menu,
            // then the config sheet, then speaker view (back to the gallery). It
            // never leaves the wall.
            if (content.handleEscape()) {
                return;
            }
            if (content.closeConfigIfOpen()) {
                return;
            }
            content.exitFocusIfAny();
            return;
        }
        // Space/arrows drive the docked transport once a filmstrip is live.
        if (content.handlePlaybackKey(event)) {
            event.preventDefault();
        }
    }

    document.addEventListener("keydown", onKeydown);

    if (options.openOnMount) {
        open();
    }

    return {
        open,
        close,
        isOpen: () => !wallPage.hidden,
        applyRunConfig: (config, applyOptions) => content.applyRunConfig(config, applyOptions),
        openSharedPattern: (pattern) => content.openPattern(pattern, { fromAddress: true }),
        followAddress: () => content.followAddress(),
        runFeaturedDemo: (config, options) => content.runFeaturedDemo(config, options),
        runDefaultFilmstrip: (config) => content.runDefaultFilmstrip(config),
        restoreSession: () => content.restoreSession(),
        reportRunLinkError: (message) => content.reportRunLinkError(message),
        executeMenuCommand: (command) => content.executeMenuCommand(command),
        dispose(): void {
            document.removeEventListener("keydown", onKeydown);
            content.dispose();
            wallPage.remove();
        },
    };
}
