/** The tools shown on an enlarged board: pen, eraser, brush, states, undo, and clear. */

import type { CellStateDefinition } from "../types/domain.js";
import { element as el } from "./compare-dom.js";
import { PAINT_BRUSH_SIZES, type WallPainting } from "./compare-wall-painting.js";

export interface ComparePaintToolsOptions {
    painting: WallPainting;
    /** The rule's states, dead included. */
    getStates(): readonly CellStateDefinition[];
    onClear(): void;
}

export interface ComparePaintTools {
    element: HTMLElement;
    /** Redraw the states for a new rule, starting from the pen and its first state. */
    reset(): void;
    /** Refresh undo, redo, and the pressed tools. */
    update(): void;
}

function toolButton(label: string, title: string, onClick: () => void): HTMLButtonElement {
    const button = el(
        "button",
        { class: "compare-paint-tool", type: "button", title, "aria-label": title },
        [label],
    );
    button.addEventListener("click", onClick);
    return button;
}

export function createComparePaintTools(options: ComparePaintToolsOptions): ComparePaintTools {
    const { painting } = options;
    const { tool } = painting;
    const choose = (change: Partial<typeof tool>): void => {
        Object.assign(tool, change);
        update();
    };

    const pen = toolButton("Pen", "Draw cells", () => choose({ erase: false }));
    const eraser = toolButton("Eraser", "Erase cells", () => choose({ erase: true }));
    const brushes = PAINT_BRUSH_SIZES.map((brushSize) => ({
        brushSize,
        button: toolButton(String(brushSize), `Brush size ${brushSize}`, () =>
            choose({ brushSize }),
        ),
    }));
    const undo = toolButton("Undo", "Undo the last painting change", () => painting.undo());
    const redo = toolButton("Redo", "Redo the last painting change", () => painting.redo());
    const clear = toolButton("Clear", "Clear this board", options.onClear);
    const stateGroup = el("div", {
        class: "compare-paint-group",
        role: "group",
        "aria-label": "State to draw",
    });
    let states: { value: number; button: HTMLButtonElement }[] = [];

    const toolbar = el(
        "div",
        { class: "compare-paint-tools", role: "group", "aria-label": "Painting tools" },
        [
            el("div", { class: "compare-paint-group", role: "group", "aria-label": "Tool" }, [
                pen,
                eraser,
            ]),
            el("div", { class: "compare-paint-group", role: "group", "aria-label": "Brush size" }, [
                el("span", { class: "compare-paint-label", textContent: "Brush" }),
                ...brushes.map(({ button }) => button),
            ]),
            stateGroup,
            el("div", { class: "compare-paint-group", role: "group", "aria-label": "Changes" }, [
                undo,
                redo,
                clear,
            ]),
        ],
    );

    function press(button: HTMLButtonElement, pressed: boolean): void {
        button.setAttribute("aria-pressed", pressed ? "true" : "false");
    }

    function update(): void {
        press(pen, !tool.erase);
        press(eraser, tool.erase);
        brushes.forEach(({ brushSize, button }) => press(button, brushSize === tool.brushSize));
        states.forEach(({ value, button }) => press(button, !tool.erase && value === tool.state));
        undo.disabled = !painting.canUndo();
        redo.disabled = !painting.canRedo();
    }

    function reset(): void {
        const drawable = options
            .getStates()
            .filter(({ value, paintable }) => value !== 0 && paintable !== false);
        states = drawable.map(({ value, label, color }) => {
            const swatch = el("span", { class: "compare-paint-swatch", "aria-hidden": "true" });
            swatch.style.background = color;
            const button = toolButton(label, `Draw ${label.toLowerCase()} cells`, () =>
                choose({ state: value, erase: false }),
            );
            button.prepend(swatch);
            return { value, button };
        });
        stateGroup.replaceChildren(...states.map(({ button }) => button));
        // With one state to draw, the pen already says everything.
        stateGroup.hidden = states.length < 2;
        Object.assign(tool, { erase: false, state: drawable[0]?.value ?? 1 });
        update();
    }

    reset();
    return { element: toolbar, reset, update };
}
