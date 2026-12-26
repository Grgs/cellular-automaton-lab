/**
 * Tilings that were in the catalog twice, under two names, and cells whose names changed.
 * Links, saved walls, and patterns that name the entry that was removed open the one that
 * was kept, and drawings stay on their cells.
 */

import type { BoardSize } from "./types/domain.js";

interface MergedTiling {
    /** The geometry that was kept. */
    into: string;
    /** The removed entry's label, which tiling search still finds. */
    label: string;
    /** How many rows of units the kept tiling needs for one of the removed one's. */
    rows: number;
    /** Where each of the removed tiling's cells is in the kept one, and in which unit from its own. */
    cells: Readonly<Record<string, readonly [cell: string, x: number, y: number]>>;
}

const MERGED_TILINGS = new Map<string, MergedTiling>([
    [
        "snub-square-dual",
        {
            into: "cairo-pentagonal",
            label: "Snub Square Dual",
            rows: 2,
            cells: {
                "p:s0": ["p:c", -1, -1],
                "p:s1": ["p:b", 0, -1],
                "p:s2": ["p:d", -1, -1],
                "p:s3": ["p:a", 0, 0],
                "p:s4": ["p:b", 0, 0],
                "p:s5": ["p:c", 0, 0],
                "p:s6": ["p:d", 0, 0],
                "p:s7": ["p:a", -1, 1],
            },
        },
    ],
    [
        "deltoidal-hexagonal",
        {
            into: "deltoidal-trihexagonal",
            label: "Deltoidal Hexagonal",
            rows: 1,
            cells: {
                "k:k0": ["k:s10", 0, -1],
                "k:k1": ["k:s8", 0, 0],
                "k:k2": ["k:s2", 0, 0],
                "k:k3": ["k:s4", 0, 0],
                "k:k4": ["k:s0", 0, 0],
                "k:k5": ["k:s7", 0, 0],
                "k:k6": ["k:s3", 0, 0],
                "k:k7": ["k:s5", 0, 0],
                "k:k8": ["k:s11", 0, -1],
                "k:k9": ["k:s9", 0, 0],
                "k:k10": ["k:s1", 0, 0],
                "k:k11": ["k:s6", 0, 0],
            },
        },
    ],
]);

/**
 * Ids that Penrose P1 had for its two former constructions, made of rhombs. Its tiles are
 * different now, so a link opens it at its usual size, and patterns drawn on the old tiles do
 * not fit it.
 */
const RENAMED_TILINGS = new Map([
    ["penrose-p1-pentagon-diamond", "penrose-p1"],
    ["penrose-p1-pentagon-boat-star", "penrose-p1"],
]);

/** A tiling's id today, if only its id changed. */
export function renamedTiling(name: string): string {
    return RENAMED_TILINGS.get(name) ?? name;
}

const CELL_ID = /^(.*):(-?\d+):(-?\d+)$/;

/**
 * Taylor-Socolar cells were once named by their hand, which was often the wrong one, their
 * turn in degrees, and six numbers in millionths for how they were turned and moved, of
 * which the third and the last are the middle of the long side.
 */
function currentTaylorCell(id: string): string {
    if (!id.startsWith("taylor:chirality-")) {
        return id;
    }
    const [, , turn = "", , , x = "", , , y = ""] = id.split(":");
    const units = (text: string): number => Number(text.replace("p", "").replace("n", "-")) / 1e6;
    // Steps along 0 and 60 degrees.
    const up = Math.round(units(y) / Math.sqrt(0.75));
    return `taylor:${Number(turn.split("-")[1]) / 60}:${Math.round(units(x) - up / 2)}:${up}`;
}

/** The names a tiling's removed duplicate had. */
export function formerNames(geometry: string): string[] {
    return [...MERGED_TILINGS].flatMap(([name, { into, label }]) =>
        into === geometry ? [name, label] : [],
    );
}

/** These tilings as they are in the catalog today, each once. */
export function currentGeometries(geometries: readonly string[]): string[] {
    return [
        ...new Set(geometries.map((name) => MERGED_TILINGS.get(name)?.into ?? renamedTiling(name))),
    ];
}

/** One more unit each way, for the cells that lie in the unit before their own. */
function currentSize<Size extends BoardSize>(size: Size, { rows }: MergedTiling): Size {
    return { ...size, width: size.width + 1, height: (size.height + 1) * rows };
}

/** Board sizes under today's names; a tiling's own size wins over its duplicate's. */
export function currentBoardSizes(
    sizes: Readonly<Record<string, BoardSize>>,
): Record<string, BoardSize> {
    const moved = Object.entries(sizes).flatMap(([geometry, size]) => {
        const merged = MERGED_TILINGS.get(geometry);
        return merged ? [[merged.into, currentSize(size, merged)] as const] : [];
    });
    const kept = Object.entries(sizes).filter(
        ([geometry]) => !MERGED_TILINGS.has(geometry) && !RENAMED_TILINGS.has(geometry),
    );
    return Object.fromEntries([...moved, ...kept]);
}

/** A pattern drawn on a removed tiling or on cells with former names, as the same drawing today. */
export function currentPattern<
    Spec extends BoardSize & { tiling_family: string },
    Cells extends Readonly<Record<string, number>>,
>(spec: Spec, cells: Cells): { spec: Spec; cells: Cells | Record<string, number> } {
    const merged = MERGED_TILINGS.get(spec.tiling_family);
    if (spec.tiling_family === "taylor-socolar") {
        return {
            spec,
            cells: Object.fromEntries(
                Object.entries(cells).map(([id, state]) => [currentTaylorCell(id), state]),
            ),
        };
    }
    if (!merged) {
        return { spec, cells };
    }
    return {
        spec: { ...currentSize(spec, merged), tiling_family: merged.into },
        cells: Object.fromEntries(
            Object.entries(cells).map(([id, state]) => {
                const [, cell = "", x, y] = CELL_ID.exec(id) ?? [];
                const [name, dx, dy] = merged.cells[cell] ?? [];
                return name === undefined || dx === undefined || dy === undefined
                    ? [id, state]
                    : [
                          `${name}:${Number(x) + 1 + dx}:${(Number(y) + 1) * merged.rows + dy}`,
                          state,
                      ];
            }),
        ),
    };
}
