/**
 * The tools shown under an enlarged board: what a press does, the states to draw,
 * ready-made patterns, undo, and the view. Each tool also has a key.
 */

import type { CellStateDefinition, PresetMetadata } from "../types/domain.js";
import { element as el } from "./compare-dom.js";
import {
    PAINT_BRUSH_SIZES,
    type PaintToolKind,
    type WallPainting,
} from "./compare-wall-painting.js";

const TOOLS: readonly { kind: PaintToolKind; label: string; title: string; key: string }[] = [
    { kind: "pen", label: "Pen", title: "Draw cells", key: "b" },
    { kind: "line", label: "Line", title: "Draw a line", key: "l" },
    { kind: "rectangle", label: "Box", title: "Draw a rectangle", key: "r" },
    { kind: "fill", label: "Fill", title: "Fill an area", key: "f" },
    { kind: "eraser", label: "Eraser", title: "Erase cells", key: "e" },
    { kind: "move", label: "Move", title: "Move the view", key: "m" },
    { kind: "inspect", label: "Inspect", title: "Inspect a cell and its neighbors", key: "i" },
];
/** Tools that use the brush size. */
const BRUSHED: readonly PaintToolKind[] = ["pen", "line", "rectangle", "eraser"];
/** Tools that use the chosen state. */
const COLORED: readonly PaintToolKind[] = ["pen", "line", "rectangle", "fill"];
/** The key for drawing on every copy at once. */
const KALEIDOSCOPE_KEY = "k";
const KALEIDOSCOPE_TITLE = "Draw on every copy of a cell at once";
/** The key for going past the board's edge. */
const ENDLESS_KEY = "n";
const ENDLESS_TITLE = "Go on past the edge of the board";
/** The key for going to the pattern. */
const FIND_KEY = "g";
/** Why there is nothing to move: the view shows all it can. */
const NO_ROOM = "Zoom in to move the view";
const ZOOM_STEP = 1.4;

export interface ComparePaintToolsOptions {
    painting: WallPainting;
    /** The rule's states, dead included. */
    getStates(): readonly CellStateDefinition[];
    /** The ready-made patterns for the enlarged board; empty when it has none. */
    getPatterns(): readonly PresetMetadata[];
    canRandomize(): boolean;
    /** Why this board can have no copies; null when it can. */
    getCopiesProblem(): string | null;
    /** Why this board cannot go on past its edge; null when it can. */
    getEndlessProblem(): string | null;
    isEndless(): boolean;
    onEndless(isOn: boolean): void;
    onPattern(id: string): void;
    onRandomize(): void;
    onClear(): void;
    /** Show `factor` times as much of the board. */
    onZoom(factor: number): void;
    /** Whether the view can move at its present zoom. */
    canMove(): boolean;
    onShowAll(): void;
    onResetView(): void;
    /** Go to the live cells. */
    onFind(): void;
    onToolChange(): void;
}

export interface ComparePaintTools {
    element: HTMLElement;
    /** Redraw the states for a new rule, starting from the pen and its first state. */
    reset(): void;
    /** Refresh undo, redo, the pressed tools, and the patterns on offer. */
    update(): void;
    /** Act on a tool's key; false when the key is not one. */
    handleKey(event: KeyboardEvent): boolean;
}

function toolButton(
    label: string,
    title: string,
    onClick: () => void,
    key?: string,
): HTMLButtonElement {
    const button = el(
        "button",
        {
            class: "compare-paint-tool",
            type: "button",
            title: key ? `${title} (${key.toUpperCase()})` : title,
            "aria-label": title,
            ...(key ? { "aria-keyshortcuts": key.toUpperCase() } : {}),
        },
        [label],
    );
    button.addEventListener("click", onClick);
    return button;
}

function group(name: string, children: (HTMLElement | string)[]): HTMLElement {
    return el("div", { class: "compare-paint-group", role: "group", "aria-label": name }, children);
}

export function createComparePaintTools(options: ComparePaintToolsOptions): ComparePaintTools {
    const { painting } = options;
    const { tool } = painting;
    const choose = (change: Partial<typeof tool>): void => {
        Object.assign(tool, change);
        update();
        options.onToolChange();
    };

    const tools = TOOLS.map(({ kind, label, title, key }) => ({
        kind,
        title,
        key,
        button: toolButton(label, title, () => choose({ kind }), key),
    }));
    const brushes = PAINT_BRUSH_SIZES.map((brushSize) => ({
        brushSize,
        button: toolButton(
            String(brushSize),
            `Brush size ${brushSize}`,
            () => choose({ brushSize }),
            String(brushSize),
        ),
    }));
    const kaleidoscope = toolButton(
        "Kaleidoscope",
        KALEIDOSCOPE_TITLE,
        toggleKaleidoscope,
        KALEIDOSCOPE_KEY,
    );
    const endless = toolButton("Endless", ENDLESS_TITLE, toggleEndless, ENDLESS_KEY);
    const find = toolButton("Find", "Go to the pattern", options.onFind, FIND_KEY);
    const brushGroup = group("Brush size", [
        el("span", { class: "compare-paint-label", textContent: "Brush" }),
        ...brushes.map(({ button }) => button),
    ]);
    const stateGroup = group("State to draw", []);
    const undo = toolButton("Undo", "Undo the last painting change", () => painting.undo());
    const redo = toolButton("Redo", "Redo the last painting change", () => painting.redo());
    const clear = toolButton("Clear", "Clear this board", options.onClear);
    const randomize = toolButton("Random", "Fill this board at random", options.onRandomize);
    const patternSelect = el("select", {
        class: "compare-paint-patterns",
        "aria-label": "Ready-made patterns",
        title: "Put a ready-made pattern on this board",
    });
    patternSelect.addEventListener("change", () => {
        const id = patternSelect.value;
        patternSelect.value = "";
        if (id) {
            options.onPattern(id);
        }
    });
    let states: { value: number; button: HTMLButtonElement }[] = [];
    let offered = "";

    const toolbar = el(
        "div",
        { class: "compare-paint-tools", role: "group", "aria-label": "Painting tools" },
        [
            group(
                "Tool",
                tools.map(({ button }) => button),
            ),
            group("Copies", [kaleidoscope, endless]),
            brushGroup,
            stateGroup,
            group("Changes", [undo, redo, clear, randomize, patternSelect]),
            group("View", [
                toolButton("−", "Zoom out", () => options.onZoom(ZOOM_STEP), "-"),
                toolButton("+", "Zoom in", () => options.onZoom(1 / ZOOM_STEP), "+"),
                toolButton("All", "Zoom out as far as it goes", options.onShowAll, "0"),
                toolButton("Center", "Back to the starting view", options.onResetView, "c"),
                find,
            ]),
        ],
    );

    function toggleKaleidoscope(): void {
        if (options.getCopiesProblem() !== null) {
            return;
        }
        const isOn = !tool.kaleidoscope;
        choose({
            kaleidoscope: isOn,
            // Moving and inspecting draw nothing to copy, unless there are cells already.
            ...(isOn && !options.isEndless() && (tool.kind === "move" || tool.kind === "inspect")
                ? { kind: "pen" }
                : {}),
        });
    }

    function isMoveOffered(): boolean {
        return tool.kind === "move" || options.canMove();
    }

    function toggleEndless(): void {
        if (options.isEndless() || options.getEndlessProblem() === null) {
            options.onEndless(!options.isEndless());
        }
    }

    /** Offer a button, or say why it cannot be used now. */
    function offer(
        button: HTMLButtonElement,
        title: string,
        key: string,
        problem: string | null,
    ): void {
        button.disabled = problem !== null;
        button.title = problem ?? `${title} (${key.toUpperCase()})`;
    }

    function press(button: HTMLButtonElement, pressed: boolean): void {
        button.setAttribute("aria-pressed", pressed ? "true" : "false");
    }

    function offerPatterns(): void {
        const patterns = options.getPatterns();
        const key = patterns.map(({ id }) => id).join();
        patternSelect.hidden = patterns.length === 0;
        if (key === offered) {
            return;
        }
        offered = key;
        patternSelect.replaceChildren(
            el("option", { value: "", textContent: "Patterns…" }),
            ...patterns.map(({ id, label }) => el("option", { value: id, textContent: label })),
        );
    }

    function update(): void {
        tools.forEach(({ kind, title, key, button }) => {
            press(button, kind === tool.kind);
            if (kind === "move") {
                // Zooming out while moving keeps the tool, ready for zooming back in.
                offer(button, title, key, isMoveOffered() ? null : NO_ROOM);
            }
        });
        brushes.forEach(({ brushSize, button }) => {
            press(button, brushSize === tool.brushSize);
            button.disabled = !BRUSHED.includes(tool.kind);
        });
        states.forEach(({ value, button }) =>
            press(button, COLORED.includes(tool.kind) && value === tool.state),
        );
        const problem = options.getCopiesProblem();
        press(kaleidoscope, tool.kaleidoscope && problem === null);
        offer(kaleidoscope, KALEIDOSCOPE_TITLE, KALEIDOSCOPE_KEY, problem);
        const isEndless = options.isEndless();
        press(endless, isEndless);
        // A pattern that goes on forever is everywhere.
        find.disabled = isEndless && tool.kaleidoscope;
        offer(endless, ENDLESS_TITLE, ENDLESS_KEY, options.getEndlessProblem());
        undo.disabled = !painting.canUndo();
        redo.disabled = !painting.canRedo();
        randomize.hidden = !options.canRandomize();
        offerPatterns();
    }

    function reset(): void {
        const drawable = options
            .getStates()
            .filter(({ value, paintable }) => value !== 0 && paintable !== false);
        states = drawable.map(({ value, label, color }) => {
            const swatch = el("span", { class: "compare-paint-swatch", "aria-hidden": "true" });
            swatch.style.background = color;
            const button = toolButton(label, `Draw ${label.toLowerCase()} cells`, () =>
                choose({
                    state: value,
                    ...(COLORED.includes(tool.kind) ? {} : { kind: "pen" }),
                }),
            );
            button.prepend(swatch);
            return { value, button };
        });
        stateGroup.replaceChildren(...states.map(({ button }) => button));
        // With one state to draw, the pen already says everything.
        stateGroup.hidden = states.length < 2;
        Object.assign(tool, { kind: "pen", state: drawable[0]?.value ?? 1 });
        update();
    }

    reset();
    return {
        element: toolbar,
        reset,
        update,
        handleKey(event): boolean {
            if (event.ctrlKey || event.metaKey || event.altKey) {
                return false;
            }
            const key = event.key.toLowerCase();
            const chosen = TOOLS.find((entry) => entry.key === key);
            const brushSize = PAINT_BRUSH_SIZES.find((size) => String(size) === key);
            if (chosen) {
                if (chosen.kind !== "move" || isMoveOffered()) {
                    choose({ kind: chosen.kind });
                }
            } else if (brushSize !== undefined) {
                choose({ brushSize });
            } else if (key === KALEIDOSCOPE_KEY) {
                toggleKaleidoscope();
            } else if (key === ENDLESS_KEY) {
                toggleEndless();
            } else if (key === "-" || key === "+" || key === "=") {
                options.onZoom(key === "-" ? ZOOM_STEP : 1 / ZOOM_STEP);
            } else if (key === "0") {
                options.onShowAll();
            } else if (key === "c") {
                options.onResetView();
            } else if (key === FIND_KEY) {
                options.onFind();
            } else {
                return false;
            }
            return true;
        },
    };
}
