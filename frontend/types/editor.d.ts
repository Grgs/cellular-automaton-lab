import type { CellIdentifier, CellStateUpdate } from "./domain.js";

export interface CoordinateCell {
    x: number;
    y: number;
}

export interface PaintableCell extends CellIdentifier {
    x?: number;
    y?: number;
    kind?: string;
    state?: number;
}

export interface EditorHistoryEntry {
    forwardCells: CellStateUpdate[];
    inverseCells: CellStateUpdate[];
}
