import { describe, expect, it } from "vitest";

import { createBoardCamera } from "./board-camera.js";
import { limitlessUpTo, limitsAround } from "./board-limits.js";

const WHOLE = limitsAround({ x: 0, y: 0, width: 100, height: 100 }, 100);
const HOME = { x: 40, y: 45, width: 20, height: 10 };

describe("board camera", () => {
    it("starts at the wall's own window and returns to it", () => {
        const camera = createBoardCamera();
        expect(camera.frame(HOME, WHOLE)).toEqual(HOME);
        expect(camera.isHome()).toBe(true);

        camera.zoom(0.5);
        expect(camera.frame(HOME, WHOLE)).toEqual({ x: 45, y: 47.5, width: 10, height: 5 });
        expect(camera.isHome()).toBe(false);

        camera.reset();
        expect(camera.frame(HOME, WHOLE)).toEqual(HOME);
    });

    it("keeps the point under the pointer in place while zooming", () => {
        const camera = createBoardCamera();
        camera.frame(HOME, WHOLE);
        camera.zoom(0.5, { x: 40, y: 45 });
        expect(camera.frame(HOME, WHOLE)).toEqual({ x: 40, y: 45, width: 10, height: 5 });
    });

    it("stops zooming at the closest view and at the whole board", () => {
        const camera = createBoardCamera();
        camera.frame(HOME, WHOLE);
        camera.zoom(0.0001, { x: 50, y: 50 });
        const closest = camera.frame(HOME, WHOLE);
        expect(closest.height).toBeCloseTo(HOME.height / 8);
        // Asking again neither zooms nor drifts.
        camera.zoom(0.5, { x: closest.x, y: closest.y });
        expect(camera.frame(HOME, WHOLE)).toEqual(closest);

        camera.zoom(1000);
        const all = camera.frame(HOME, WHOLE);
        expect(all).toEqual({ x: -50, y: 0, width: 200, height: 100 });
        camera.reset();
        camera.showAll();
        expect(camera.frame(HOME, WHOLE)).toEqual(all);
    });

    it("does not move off the board", () => {
        const camera = createBoardCamera();
        camera.frame(HOME, WHOLE);
        camera.move(-500, 3);
        expect(camera.frame(HOME, WHOLE)).toEqual({ ...HOME, x: 0, y: 48 });
        camera.move(1000, 1000);
        expect(camera.frame(HOME, WHOLE)).toEqual({ ...HOME, x: 80, y: 90 });
    });

    it("keeps its zoom and middle when the tile changes shape", () => {
        const camera = createBoardCamera();
        camera.frame(HOME, WHOLE);
        camera.zoom(0.5);
        camera.frame(HOME, WHOLE);
        const tall = { x: 45, y: 40, width: 10, height: 10 };
        expect(camera.frame(tall, WHOLE)).toEqual({ x: 47.5, y: 47.5, width: 5, height: 5 });
    });

    it("goes anywhere on an endless tiling, and widens around where it is", () => {
        const camera = createBoardCamera();
        const endless = limitlessUpTo(40);
        camera.frame(HOME, endless);
        camera.move(-5000, 3000);
        expect(camera.frame(HOME, endless)).toEqual({ ...HOME, x: -4960, y: 3045 });
        camera.showAll();
        const widest = { x: -4990, y: 3030, width: 80, height: 40 };
        expect(camera.frame(HOME, endless)).toEqual(widest);
        camera.zoom(10);
        expect(camera.frame(HOME, endless)).toEqual(widest);
        // With its edge back, the view is on the board again.
        expect(camera.frame(HOME, WHOLE).x).toBe(0);
    });

    it("closes in on a start that would show the board's edge", () => {
        const camera = createBoardCamera();
        const limits = { ...WHOLE, tallest: 5 };
        const start = { x: 45, y: 47.5, width: 10, height: 5 };
        expect(camera.frame(HOME, limits)).toEqual(start);
        expect(camera.isHome()).toBe(true);
        camera.zoom(10);
        expect(camera.frame(HOME, limits)).toEqual(start);
    });

    it("brings a part of the board into view, no closer than the start", () => {
        const camera = createBoardCamera();
        camera.frame(HOME, WHOLE);
        camera.reveal({ x: 10, y: 20, width: 2, height: 2 });
        expect(camera.frame(HOME, WHOLE)).toEqual({ x: 1, y: 16, width: 20, height: 10 });
        camera.reveal({ x: 20, y: 30, width: 50, height: 10 });
        expect(camera.frame(HOME, WHOLE)).toEqual({ x: 15, y: 20, width: 60, height: 30 });
    });
});
