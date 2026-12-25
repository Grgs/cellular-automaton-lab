import { describe, expect, it } from "vitest";

import { createFilledLimits } from "./board-limits.js";
import type { WindowFrame } from "./board-window.js";

/** An L of tiles: a square 20 wide without its top right quarter. */
const isOnL = (x: number, y: number): boolean =>
    x >= 0 && x <= 20 && y >= 0 && y <= 20 && (x <= 10 || y >= 10);
const WHOLE = { x: 0, y: 0, width: 20, height: 20 };
const limits = createFilledLimits(WHOLE, { x: 5, y: 15 }, 0.5, isOnL)(1);

const view = (x: number, y: number, size: number): WindowFrame => ({
    x,
    y,
    width: size,
    height: size,
});

describe("board limits", () => {
    it("leaves a view alone where tiles fill it", () => {
        const inside = view(3.21, 9.87, 4);
        expect(limits.place(inside)).toBe(inside);
    });

    it("stops a view at the edge, and lets it slide along", () => {
        expect(limits.place(view(-3, 6.3, 4))).toEqual(view(0, 6.3, 4));
        expect(limits.place(view(7, 2.3, 4))).toEqual(view(6, 2.3, 4));
        // Around the inner corner, by the shorter way.
        expect(limits.place(view(9, 9.5, 4))).toEqual(view(9, 10, 4));
    });

    it("reaches every arm of the patch", () => {
        expect(limits.place(view(-50, -50, 8))).toEqual(view(0, 0, 8));
        expect(limits.place(view(50, 50, 8))).toEqual(view(12, 12, 8));
    });

    it("zooms out to the largest view that tiles fill", () => {
        expect(limits.tallest).toBeCloseTo(10, 1);
    });

    it("knows when there is nowhere to go", () => {
        expect(limits.hasRoom(view(5, 10, 8))).toBe(true);
        const square = createFilledLimits(WHOLE, { x: 10, y: 10 }, 0.5, (x, y) => x >= 0 && y >= 0);
        expect(square(1).hasRoom(view(0, 0, 20))).toBe(false);
        expect(square(1).hasRoom(view(0, 0, 18))).toBe(true);
    });

    it("keeps the middle of a patch too thin for a view", () => {
        expect(limits.place(view(0, 0, 14))).toEqual(view(-2, 8, 14));
    });
});
