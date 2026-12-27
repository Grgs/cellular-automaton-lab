import { describe, expect, it } from "vitest";

import { createBoardPinch } from "./board-pinch.js";

function finger(id: number, x: number, y: number, init: PointerEventInit = {}): PointerEvent {
    return new PointerEvent("pointermove", {
        pointerId: id,
        pointerType: "touch",
        isPrimary: id === 1,
        clientX: x,
        clientY: y,
        ...init,
    });
}

describe("board pinch", () => {
    it("reports how two fingers spread and move together", () => {
        const pinch = createBoardPinch();
        expect(pinch.press(finger(1, 100, 100))).toBe(false);
        expect(pinch.move(finger(1, 100, 100))).toBeNull();
        expect(pinch.press(finger(2, 200, 100))).toBe(true);
        expect(pinch.move(finger(2, 300, 100))).toEqual({
            from: { x: 150, y: 100 },
            to: { x: 200, y: 100 },
            factor: 0.5,
        });
        expect(pinch.move(finger(1, 200, 100))?.factor).toBe(2);
    });

    it("stops when a finger lifts, and goes on when one comes back", () => {
        const pinch = createBoardPinch();
        pinch.press(finger(1, 100, 100));
        pinch.press(finger(2, 200, 100));
        pinch.release(finger(2, 200, 100));
        expect(pinch.move(finger(1, 150, 100))).toBeNull();
        expect(pinch.press(finger(3, 250, 100))).toBe(true);
        expect(pinch.move(finger(3, 350, 100))?.factor).toBe(0.5);
    });

    it("leaves the zoom alone while the fingers touch each other", () => {
        const pinch = createBoardPinch();
        pinch.press(finger(1, 100, 100));
        pinch.press(finger(2, 110, 100));
        expect(pinch.move(finger(2, 101, 100))?.factor).toBe(1);
    });

    it("ignores the mouse, and a finger whose end was never reported", () => {
        const pinch = createBoardPinch();
        pinch.press(finger(1, 100, 100));
        expect(pinch.press(finger(9, 0, 0, { pointerType: "mouse", isPrimary: true }))).toBe(false);
        // A new first finger means that no other is down.
        expect(pinch.press(finger(4, 200, 100, { isPrimary: true }))).toBe(false);
        pinch.reset();
        expect(pinch.move(finger(4, 220, 100))).toBeNull();
    });
});
