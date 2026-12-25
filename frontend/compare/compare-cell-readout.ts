/** Says what one cell is and how its neighbors are doing, and points them out on the board. */

import type { CellStateDefinition, TopologyPreview } from "../types/domain.js";
import type { SparseCells } from "./board-timeline.js";
import { element as el } from "./compare-dom.js";
import { markBoardCells } from "./compare-thumbnail.js";

export interface InspectedBoard {
    cells: TopologyPreview["cells"];
    /** Per cell, the neighbors its rule counts, as indexes; one can be there twice. */
    neighbors: readonly (readonly number[])[];
    states: Readonly<SparseCells>;
    svg: SVGSVGElement;
}

export interface CompareCellReadout {
    element: HTMLElement;
    /** Describe a cell; null clears the readout. */
    show(cellId: string | null, board: InspectedBoard | null): void;
    /** Describe the same cell again after its board moved on. */
    refresh(board: InspectedBoard): void;
    isShown(): boolean;
}

/** "triangle-up" reads better as "triangle up". */
function shapeName(kind: string): string {
    return kind.replace(/[-_]+/g, " ");
}

export function createCompareCellReadout(
    getStates: () => readonly CellStateDefinition[],
): CompareCellReadout {
    const element = el("div", {
        class: "compare-cell-readout",
        "aria-live": "polite",
        hidden: true,
    });
    let shownId: string | null = null;
    let marked: SVGSVGElement | null = null;

    function show(cellId: string | null, board: InspectedBoard | null): void {
        const index = board?.cells.findIndex(({ id }) => id === cellId) ?? -1;
        const cell = board?.cells[index];
        if (marked && marked !== board?.svg) {
            markBoardCells(marked, null, []);
        }
        if (!board || !cell) {
            if (marked) {
                markBoardCells(marked, null, []);
            }
            shownId = null;
            marked = null;
            element.hidden = true;
            element.textContent = "";
            return;
        }
        const neighborIds = (board.neighbors[index] ?? []).flatMap(
            (neighbor) => board.cells[neighbor]?.id ?? [],
        );
        if (shownId !== cell.id || marked !== board.svg) {
            markBoardCells(board.svg, cell.id, neighborIds);
        }
        shownId = cell.id;
        marked = board.svg;
        const state = board.states[cell.id] ?? 0;
        const label = getStates().find(({ value }) => value === state)?.label ?? `State ${state}`;
        const lit = neighborIds.filter((id) => (board.states[id] ?? 0) !== 0).length;
        const text = [
            `${shapeName(cell.kind)}, ${cell.vertices.length} sides`,
            label,
            `${lit} of ${neighborIds.length} neighbors live`,
            cell.id,
        ].join(" · ");
        if (element.textContent !== text) {
            element.textContent = text;
        }
        element.hidden = false;
    }

    return {
        element,
        show(cellId, board): void {
            element.setAttribute("aria-live", "polite");
            show(cellId, board);
        },
        refresh(board): void {
            // A playing board changes this several times a second.
            element.setAttribute("aria-live", "off");
            show(shownId, board);
        },
        isShown: () => shownId !== null,
    };
}
