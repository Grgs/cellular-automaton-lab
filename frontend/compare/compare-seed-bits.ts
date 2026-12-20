/**
 * Conversions between the shared seed string and a board's cells.
 *
 * Character i of the seed lands on `seed_order[i]` of each board. It is 0 for a
 * dead cell and 1 for a live one; rules with more states use their digits too.
 */

/** The longest seed the engines accept. */
export const MAX_SEED_LENGTH = 10000;

/** Drop the spaces and other separators people type between bit groups. */
export function normalizeSeedBits(raw: string): string {
    return raw.replace(/[^0-9]/g, "");
}

export function countLiveBits(bits: string): number {
    return (bits.match(/[1-9]/g) ?? []).length;
}

/** How much of a seed lands on a board with `cellCount` cells. */
export function seedFit(bits: string, cellCount: number): "all" | "part" | "none" {
    const live = countLiveBits(bits);
    const landed = countLiveBits(bits.slice(0, cellCount));
    return landed === live ? "all" : landed > 0 ? "part" : "none";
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
        bits += String(cellsById[order[index] ?? ""] ?? 0);
    }
    return bits;
}
