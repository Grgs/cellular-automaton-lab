import { describe, expect, it, vi } from "vitest";

import {
    FilmstripPlayer,
    LAST_GENERATION,
    NEARLY_DONE_TICKS,
    SETTLED_TICKS,
} from "./filmstrip-player.js";

function advance(player: FilmstripPlayer, ticks: number): void {
    for (let tick = 0; tick < ticks; tick += 1) {
        player.advance();
    }
}

describe("FilmstripPlayer", () => {
    it("advances one generation per tick, only while playing", () => {
        const player = new FilmstripPlayer();
        expect(player.state).toEqual({ index: 0, playing: false, furthest: 0 });
        player.advance();
        expect(player.index).toBe(0);

        player.play();
        advance(player, 2);
        expect(player.state).toEqual({ index: 2, playing: true, furthest: 2 });
    });

    it("rests once every board has settled, then starts over", () => {
        const player = new FilmstripPlayer({ isSettled: (index) => index >= 3 });
        player.play();
        advance(player, 3 + SETTLED_TICKS - 1);
        expect(player.index).toBe(3 + SETTLED_TICKS - 1);
        player.advance();
        expect(player.state).toMatchObject({ index: 0, playing: true });
        // The whole run stays within reach of the scrubber.
        expect(player.state.furthest).toBe(3 + SETTLED_TICKS - 1);
    });

    it("starts over without a rest once no board shows anything", () => {
        const player = new FilmstripPlayer({
            isSettled: (index) => index >= 20,
            isBlank: (index) => index >= 20,
        });
        player.play();
        advance(player, 20);
        expect(player.index).toBe(20);
        player.advance();
        expect(player.state).toMatchObject({ index: 0, playing: true });
    });

    it("starts over before the first pattern leaves, when the others are nearly done", () => {
        const player = new FilmstripPlayer({
            hasLeft: (index) => index >= 14,
            isSettled: (index) => index >= 14 + NEARLY_DONE_TICKS,
        });
        player.play();
        advance(player, 13);
        expect(player.index).toBe(13);
        player.advance();
        expect(player.state).toMatchObject({ index: 0, playing: true, furthest: 13 });

        const scan = player.findEnd();
        let next = scan.next();
        while (!next.done) {
            next = scan.next();
        }
        expect(next.value).toBe(13);
    });

    it("goes no further than the boards can be run", () => {
        const player = new FilmstripPlayer({ isStuck: (index) => index >= 5 });
        const scan = player.findEnd();
        let next = scan.next();
        while (!next.done) {
            next = scan.next();
        }
        expect(next.value).toBe(5);

        player.seek(4);
        player.step();
        player.step();
        expect(player.index).toBe(5);
        player.step(-1);
        expect(player.index).toBe(4);
    });

    it("runs on after a pattern leaves while another board has long to go", () => {
        const player = new FilmstripPlayer({
            hasLeft: (index) => index >= 14,
            isSettled: () => false,
        });
        player.play();
        advance(player, 60);
        expect(player.index).toBe(60);
    });

    it("runs on through empty boards when a pattern is about to return", () => {
        const player = new FilmstripPlayer({
            isSettled: (index) => index >= 20 && index < 23,
            isBlank: (index) => index >= 20 && index < 23,
        });
        player.play();
        advance(player, 30);
        expect(player.index).toBe(30);
    });

    it("rests after a run that is over at once, instead of flickering", () => {
        const player = new FilmstripPlayer({
            isSettled: (index) => index >= 1,
            isBlank: (index) => index >= 1,
        });
        player.play();
        advance(player, SETTLED_TICKS);
        expect(player.index).toBe(SETTLED_TICKS);
        player.advance();
        expect(player.index).toBe(0);
    });

    it("rests again when played from a settled generation", () => {
        const player = new FilmstripPlayer({ isSettled: () => true });
        player.seek(40);
        player.play();
        player.advance();
        expect(player.index).toBe(41);
    });

    it("runs on past a settled wall while it may not start over", () => {
        let canRestart = false;
        const player = new FilmstripPlayer({
            isSettled: () => true,
            canRestart: () => canRestart,
        });
        player.play();
        advance(player, SETTLED_TICKS * 3);
        expect(player.index).toBe(SETTLED_TICKS * 3);
        canRestart = true;
        advance(player, SETTLED_TICKS);
        expect(player.index).toBe(0);
    });

    it("ends at the last generation: starting over, or stopping", () => {
        let canRestart = true;
        const player = new FilmstripPlayer({ canRestart: () => canRestart });
        player.seek(LAST_GENERATION + 5);
        expect(player.index).toBe(LAST_GENERATION);
        player.play();
        player.advance();
        expect(player.state).toMatchObject({ index: 0, playing: true });

        canRestart = false;
        player.seek(LAST_GENERATION);
        player.play();
        player.advance();
        expect(player.state).toMatchObject({ index: LAST_GENERATION, playing: false });
    });

    it("steps and seeks within the run, pausing playback", () => {
        const player = new FilmstripPlayer();
        player.play();
        player.step(2);
        expect(player.state).toEqual({ index: 2, playing: false, furthest: 2 });
        player.step(-10);
        expect(player.state).toEqual({ index: 0, playing: false, furthest: 2 });
    });

    it("ignores the clock while held", () => {
        const player = new FilmstripPlayer();
        player.play();
        player.hold(true);
        player.advance();
        expect(player.index).toBe(0);
        player.hold(false);
        player.advance();
        expect(player.index).toBe(1);
    });

    it("notifies subscribers on state changes and unsubscribes cleanly", () => {
        const player = new FilmstripPlayer();
        const listener = vi.fn();
        const unsubscribe = player.subscribe(listener);

        player.play();
        player.advance();
        expect(listener.mock.calls.at(-1)?.[0]).toMatchObject({ index: 1, playing: true });

        listener.mockClear();
        unsubscribe();
        player.advance();
        expect(listener).not.toHaveBeenCalled();
    });

    it("finds where the run ends without moving", () => {
        const player = new FilmstripPlayer({ isSettled: (index) => index >= 30 });
        player.seek(5);
        const scan = player.findEnd();
        let next = scan.next();
        while (!next.done) {
            next = scan.next();
        }
        expect(next.value).toBe(30);
        expect(player.index).toBe(5);
    });

    it("ends a run that never settles at the last generation", () => {
        const scan = new FilmstripPlayer().findEnd();
        let next = scan.next();
        while (!next.done) {
            next = scan.next();
        }
        expect(next.value).toBe(LAST_GENERATION);
    });

    it("ignores a settled stretch too short to rest on", () => {
        const player = new FilmstripPlayer({
            isSettled: (index) => (index >= 10 && index < 12) || index >= 50,
        });
        const scan = player.findEnd();
        let next = scan.next();
        while (!next.done) {
            next = scan.next();
        }
        expect(next.value).toBe(50);
    });
});
