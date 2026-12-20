import { describe, expect, it, vi } from "vitest";

import { FilmstripPlayer, MAX_ENDLESS_FRAMES } from "./filmstrip-player.js";

describe("FilmstripPlayer", () => {
    it("starts paused on the first frame", () => {
        const player = new FilmstripPlayer(10);
        expect(player.index).toBe(0);
        expect(player.playing).toBe(false);
        expect(player.frameCount).toBe(10);
        expect(player.atEnd).toBe(false);
    });

    it("advances one frame per tick only while playing", () => {
        const player = new FilmstripPlayer(4);
        player.advance();
        expect(player.index).toBe(0); // paused: no movement

        player.play();
        player.advance();
        player.advance();
        expect(player.index).toBe(2);
    });

    it("stops on the last frame when not looping", () => {
        const player = new FilmstripPlayer(3);
        player.play();
        player.advance(); // 1
        player.advance(); // 2 (last)
        expect(player.index).toBe(2);
        expect(player.atEnd).toBe(true);
        player.advance(); // stays, stops
        expect(player.index).toBe(2);
        expect(player.playing).toBe(false);
    });

    it("wraps to the start when looping", () => {
        const player = new FilmstripPlayer(3, { loop: true });
        player.play();
        player.advance(); // 1
        player.advance(); // 2
        player.advance(); // wraps to 0, still playing
        expect(player.index).toBe(0);
        expect(player.playing).toBe(true);
    });

    it("wraps to loopStart instead of frame 0 when a sub-window loop is set", () => {
        const player = new FilmstripPlayer(5, { loop: true, loopStart: 2 });
        player.seek(4);
        player.play();
        player.advance(); // at last frame -> wraps to loopStart
        expect(player.index).toBe(2);
        expect(player.playing).toBe(true);
    });

    it("replays from the start when played after reaching the end", () => {
        const player = new FilmstripPlayer(3);
        player.seek(2);
        expect(player.atEnd).toBe(true);
        player.play();
        expect(player.index).toBe(0);
        expect(player.playing).toBe(true);
    });

    it("clamps step and seek to the valid range and pauses", () => {
        const player = new FilmstripPlayer(5);
        player.play();
        player.step(2);
        expect(player.index).toBe(2);
        expect(player.playing).toBe(false); // manual control pauses

        player.step(-10);
        expect(player.index).toBe(0);
        player.seek(99);
        expect(player.index).toBe(4);
    });

    it("does not play a single-frame (or empty) filmstrip", () => {
        const single = new FilmstripPlayer(1);
        single.play();
        expect(single.playing).toBe(false);

        const empty = new FilmstripPlayer(0);
        empty.play();
        empty.advance();
        expect(empty.index).toBe(0);
        expect(empty.playing).toBe(false);
    });

    it("runs on past the loop while endless, then loops again", () => {
        const player = new FilmstripPlayer(3, { loop: true, loopStart: 1 });
        player.setEndless(true);
        player.seek(2);
        player.play();
        player.advance();
        player.advance();
        expect(player.state).toMatchObject({ index: 4, frameCount: 5, playing: true });

        player.step(-1);
        expect(player.state).toMatchObject({ index: 3, frameCount: 5, playing: false });

        player.play();
        player.setEndless(false);
        expect(player.state).toMatchObject({ index: 2, frameCount: 3, playing: true });
        player.advance();
        expect(player.index).toBe(1);
    });

    it("stops an endless run at its limit", () => {
        const player = new FilmstripPlayer(3, { loop: true });
        player.setEndless(true);
        player.seek(MAX_ENDLESS_FRAMES + 5);
        expect(player.index).toBe(MAX_ENDLESS_FRAMES - 1);
        player.play();
        player.advance();
        expect(player.state).toMatchObject({ index: MAX_ENDLESS_FRAMES - 1, playing: false });
    });

    it("ignores the clock while held", () => {
        const player = new FilmstripPlayer(5);
        player.play();
        player.hold(true);
        player.advance();
        expect(player.index).toBe(0);
        player.hold(false);
        player.advance();
        expect(player.index).toBe(1);
    });

    it("notifies subscribers on state changes and unsubscribes cleanly", () => {
        const player = new FilmstripPlayer(5);
        const listener = vi.fn();
        const unsubscribe = player.subscribe(listener);

        player.play();
        player.advance();
        expect(listener).toHaveBeenCalled();
        expect(listener.mock.calls.at(-1)?.[0]).toMatchObject({ index: 1, playing: true });

        listener.mockClear();
        unsubscribe();
        player.advance();
        expect(listener).not.toHaveBeenCalled();
    });
});
