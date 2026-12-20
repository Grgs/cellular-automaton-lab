/**
 * Conversions between the shared bit-string seed and a board's generation 0.
 *
 * Bit i of the seed lands on `seed_order[i]` of each board, so a painted cell
 * pulls back to a bit, and a bit string projects forward onto every board.
 */

import type { SeedFilmstripResult, TopologyFilmstrip } from "../types/domain.js";

/** Drop the spaces and other separators people type between bit groups. */
export function normalizeSeedBits(raw: string): string {
    return raw.replace(/[^01]/g, "");
}

export function countLiveBits(bits: string): number {
    return (bits.match(/1/g) ?? []).length;
}

/** Flip one bit, extending a short seed with zeros to reach it. */
export function toggleSeedBit(bits: string, index: number): string {
    const padded = bits.padEnd(index + 1, "0");
    const flipped = padded[index] === "1" ? "0" : "1";
    return padded.slice(0, index) + flipped + padded.slice(index + 1);
}

/** Pull a board's cells back to the shortest seed that reproduces them. */
export function reconstructSeedBits(
    order: readonly string[],
    cellsById: Readonly<Record<string, number>>,
): string {
    const indexOf = new Map(order.map((cellId, index) => [cellId, index]));
    let maxIndex = -1;
    for (const cellId of Object.keys(cellsById)) {
        const index = indexOf.get(cellId);
        if (index !== undefined && index > maxIndex) {
            maxIndex = index;
        }
    }
    if (maxIndex < 0) {
        return "0";
    }
    let bits = "";
    for (let index = 0; index <= maxIndex; index += 1) {
        bits += cellsById[order[index]!] ? "1" : "0";
    }
    return bits;
}

/**
 * Replace every board's generation 0 with the projected seed. Boards without a
 * traversal order keep their frames; `changed` lists the ones that moved.
 */
export function projectSeedOntoFrameZero(
    filmstrip: SeedFilmstripResult,
    bits: string,
): { filmstrip: SeedFilmstripResult; changed: TopologyFilmstrip[] } {
    const changed: TopologyFilmstrip[] = [];
    const tilings = filmstrip.tilings.map((tiling) => {
        const order = tiling.seed_order;
        if (!order || order.length === 0 || tiling.frames.length === 0) {
            return tiling;
        }
        const frame: Record<string, number> = {};
        for (let index = 0; index < bits.length && index < order.length; index += 1) {
            if (bits[index] === "1") {
                frame[order[index]!] = 1;
            }
        }
        const projected = { ...tiling, frames: [frame, ...tiling.frames.slice(1)] };
        changed.push(projected);
        return projected;
    });
    return { filmstrip: { ...filmstrip, tilings }, changed };
}
