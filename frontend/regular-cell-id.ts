/** The id of a cell on the square, hexagonal, and triangular boards. */
export function regularCellId(x: number, y: number): string {
    return `c:${x}:${y}`;
}
