/** The Setup sheet's tabs: one connected tablist with roving focus. */

import { element as el } from "./compare-dom.js";
import type { CompareConfigTab } from "./compare-menu-command.js";

const TABS: ReadonlyArray<readonly [CompareConfigTab, string]> = [
    ["setup", "Setup"],
    ["tilings", "Tilings"],
    ["help", "Help"],
    ["saved", "Saved"],
];

export interface CompareConfigTabs {
    tablist: HTMLElement;
    panels: HTMLElement[];
    activate(tab: CompareConfigTab, options?: { focus?: boolean }): void;
    isActive(tab: CompareConfigTab): boolean;
}

export function createCompareConfigTabs(
    content: Record<CompareConfigTab, Array<Node | string>>,
): CompareConfigTabs {
    const entries = TABS.map(([tab, label]) => ({
        tab,
        button: el("button", {
            class: "compare-config-tab",
            type: "button",
            role: "tab",
            id: `compare-config-tab-${tab}`,
            "aria-controls": `compare-config-panel-${tab}`,
            textContent: label,
        }),
        panel: el(
            "section",
            {
                class: `compare-config-panel compare-config-panel-${tab}`,
                role: "tabpanel",
                id: `compare-config-panel-${tab}`,
                "aria-labelledby": `compare-config-tab-${tab}`,
            },
            content[tab],
        ),
    }));

    function activate(tab: CompareConfigTab, options: { focus?: boolean } = {}): void {
        for (const entry of entries) {
            const active = entry.tab === tab;
            entry.button.classList.toggle("is-active", active);
            entry.button.setAttribute("aria-selected", active ? "true" : "false");
            entry.button.tabIndex = active ? 0 : -1;
            entry.panel.hidden = !active;
            if (active && options.focus) {
                entry.button.focus();
            }
        }
    }

    function handleKeydown(event: KeyboardEvent): void {
        const activeIndex = entries.findIndex((entry) => entry.button === document.activeElement);
        if (activeIndex < 0) {
            return;
        }
        const nextIndex = {
            ArrowLeft: (activeIndex + entries.length - 1) % entries.length,
            ArrowRight: (activeIndex + 1) % entries.length,
            Home: 0,
            End: entries.length - 1,
        }[event.key];
        if (nextIndex === undefined) {
            return;
        }
        event.preventDefault();
        activate(entries[nextIndex]!.tab, { focus: true });
    }

    for (const entry of entries) {
        entry.button.addEventListener("click", () => activate(entry.tab, { focus: true }));
        entry.button.addEventListener("keydown", handleKeydown);
    }
    activate("setup");

    return {
        tablist: el(
            "div",
            {
                class: "compare-config-tabs",
                role: "tablist",
                "aria-label": "Configuration views",
                "aria-orientation": "horizontal",
            },
            entries.map((entry) => entry.button),
        ),
        panels: entries.map((entry) => entry.panel),
        activate,
        isActive: (tab) => entries.some((entry) => entry.tab === tab && !entry.panel.hidden),
    };
}
