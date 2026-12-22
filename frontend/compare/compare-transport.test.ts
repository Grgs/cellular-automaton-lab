import { afterEach, describe, expect, it, vi } from "vitest";

import {
    createFilmstripTransport,
    type FilmstripTransportController,
    type IntervalScheduler,
} from "./compare-transport.js";
import { FilmstripPlayer } from "./filmstrip-player.js";

function manualScheduler(): {
    scheduler: IntervalScheduler;
    tick(): void;
    active(): number;
} {
    const handlers = new Map<number, () => void>();
    let nextId = 1;
    return {
        scheduler: {
            setInterval(handler: () => void): number {
                const id = nextId++;
                handlers.set(id, handler);
                return id;
            },
            clearInterval(id: number): void {
                handlers.delete(id);
            },
        },
        tick(): void {
            for (const handler of [...handlers.values()]) {
                handler();
            }
        },
        active(): number {
            return handlers.size;
        },
    };
}

function control(transport: FilmstripTransportController, title: string): HTMLButtonElement {
    const button = transport.element.querySelector<HTMLButtonElement>(
        `.compare-filmstrip-btn[title="${title}"]`,
    );
    if (!button) {
        throw new Error(`missing control: ${title}`);
    }
    return button;
}

function counterText(transport: FilmstripTransportController): string | null {
    return transport.element.querySelector(".compare-filmstrip-counter")?.textContent ?? null;
}

describe("createFilmstripTransport", () => {
    afterEach(() => {
        document.body.innerHTML = "";
    });

    it("renders a disabled idle bar before any player is attached", () => {
        const clock = manualScheduler();
        const transport = createFilmstripTransport({ scheduler: clock.scheduler });

        expect(control(transport, "Play / pause").disabled).toBe(true);
        expect(control(transport, "Step forward one generation").disabled).toBe(true);
        expect(
            transport.element.querySelector<HTMLInputElement>(".compare-filmstrip-scrubber")
                ?.disabled,
        ).toBe(true);
        expect(counterText(transport)).toBe("—");
    });

    it("runs the comparison from the idle play button when a run action is provided", () => {
        const clock = manualScheduler();
        const runs: number[] = [];
        const transport = createFilmstripTransport({
            scheduler: clock.scheduler,
            onRun: () => runs.push(1),
        });
        // Idle, the play button is the primary "Run comparison" action.
        const play = control(transport, "Run every selected tiling on a shared clock");
        expect(play.textContent).toBe("Run comparison");
        expect(play.disabled).toBe(true);
        play.click();
        expect(runs).toEqual([]); // gated until the run is enabled

        transport.setIdleRunEnabled(true);
        expect(play.disabled).toBe(false);
        play.click();
        expect(runs).toEqual([1]);

        // Once a player attaches, the same button toggles playback, not the run.
        transport.attach(new FilmstripPlayer());
        control(transport, "Play / pause").click();
        expect(clock.active()).toBe(1);
        expect(runs).toEqual([1]);
    });

    it("primes and enables the controls when a multi-frame player attaches", () => {
        const clock = manualScheduler();
        const transport = createFilmstripTransport({ scheduler: clock.scheduler });

        transport.attach(new FilmstripPlayer());

        expect(control(transport, "Play / pause").disabled).toBe(false);
        expect(counterText(transport)).toBe("gen 0");
    });

    it("drives the shared clock from the play control", () => {
        const clock = manualScheduler();
        const transport = createFilmstripTransport({ scheduler: clock.scheduler });
        transport.attach(new FilmstripPlayer());

        expect(clock.active()).toBe(0);
        control(transport, "Play / pause").click();
        expect(clock.active()).toBe(1);
        clock.tick(); // -> gen 1
        expect(counterText(transport)).toBe("gen 1");

        control(transport, "Play / pause").click(); // pause
        expect(clock.active()).toBe(0);
    });

    it("reports play-state transitions once, including a detach while playing", () => {
        const clock = manualScheduler();
        const onPlayStateChange = vi.fn();
        const transport = createFilmstripTransport({
            scheduler: clock.scheduler,
            onPlayStateChange,
        });
        transport.attach(new FilmstripPlayer());
        expect(onPlayStateChange).not.toHaveBeenCalled();

        control(transport, "Play / pause").click();
        expect(onPlayStateChange).toHaveBeenCalledExactlyOnceWith(true);

        // Frames advance without re-reporting the unchanged play state.
        clock.tick();
        clock.tick();
        expect(onPlayStateChange).toHaveBeenCalledTimes(1);

        transport.detach();
        expect(onPlayStateChange).toHaveBeenLastCalledWith(false);
        expect(onPlayStateChange).toHaveBeenCalledTimes(2);
    });

    it("re-times a running clock when the speed is set", () => {
        const clock = manualScheduler();
        const transport = createFilmstripTransport({ scheduler: clock.scheduler });
        transport.attach(new FilmstripPlayer());

        control(transport, "Play / pause").click();
        expect(clock.active()).toBe(1);
        transport.setSpeed(2);
        expect(clock.active()).toBe(1); // still exactly one interval, re-timed
        expect(
            transport.element.querySelector<HTMLSelectElement>(".compare-filmstrip-speed")?.value,
        ).toBe("2");
    });

    it("stops the clock and returns to idle on detach", () => {
        const clock = manualScheduler();
        const transport = createFilmstripTransport({ scheduler: clock.scheduler });
        transport.attach(new FilmstripPlayer());
        control(transport, "Play / pause").click();
        expect(clock.active()).toBe(1);

        transport.detach();

        expect(clock.active()).toBe(0);
        expect(control(transport, "Play / pause").disabled).toBe(true);
        expect(counterText(transport)).toBe("—");
    });

    it("pauses playback without detaching the active player", () => {
        const clock = manualScheduler();
        const transport = createFilmstripTransport({ scheduler: clock.scheduler });
        transport.attach(new FilmstripPlayer());
        control(transport, "Play / pause").click();
        expect(clock.active()).toBe(1);

        transport.pause();

        expect(clock.active()).toBe(0);
        expect(control(transport, "Play / pause").disabled).toBe(false);
        expect(control(transport, "Play / pause").textContent).toBe("▶ Play");
        expect(counterText(transport)).toBe("gen 0");
    });

    it("drives the attached player through toggle and step (keyboard idioms)", () => {
        const clock = manualScheduler();
        const transport = createFilmstripTransport({ scheduler: clock.scheduler });
        transport.attach(new FilmstripPlayer());

        transport.step(1);
        expect(counterText(transport)).toBe("gen 1");
        transport.toggle();
        expect(clock.active()).toBe(1); // playing
        transport.toggle();
        expect(clock.active()).toBe(0); // paused
    });

    it("quiets the controls while busy so a rebuild cannot eat a play press", () => {
        const clock = manualScheduler();
        const transport = createFilmstripTransport({ scheduler: clock.scheduler });
        transport.attach(new FilmstripPlayer());
        const play = control(transport, "Play / pause");

        transport.setBusy(true);

        expect(play.disabled).toBe(true);
        expect(control(transport, "Step forward one generation").disabled).toBe(true);
        play.click();
        transport.toggle(); // keyboard idiom is gated too
        expect(clock.active()).toBe(0); // nothing started playing

        // The fresh filmstrip attaches mid-rebuild; the gate must hold until
        // the rebuild lifts it, then the controls come back.
        transport.attach(new FilmstripPlayer());
        expect(play.disabled).toBe(true);

        transport.setBusy(false);
        expect(play.disabled).toBe(false);
        play.click();
        expect(clock.active()).toBe(1);
    });

    it("fast-forwards to the end of the run in slices, paused", () => {
        const clock = manualScheduler();
        let time = 0;
        // Each look at the clock costs 5 ms, so a slice checks a few generations.
        const transport = createFilmstripTransport({
            scheduler: clock.scheduler,
            now: () => (time += 5),
        });
        const player = new FilmstripPlayer({ isSettled: (index) => index >= 40 });
        transport.attach(player);
        player.play();

        control(transport, "Fast-forward to the end of the run").click();
        expect(player.playing).toBe(false);
        expect(player.index).toBe(0);
        expect(clock.active()).toBe(1);
        for (let tick = 0; tick < 100 && clock.active() > 0; tick += 1) {
            clock.tick();
        }
        expect(clock.active()).toBe(0);
        expect(player.state).toEqual({ index: 40, playing: false, furthest: 40 });
        expect(counterText(transport)).toBe("gen 40");
    });

    it("drops a fast-forward when another control is used", () => {
        const clock = manualScheduler();
        let time = 0;
        const transport = createFilmstripTransport({
            scheduler: clock.scheduler,
            now: () => (time += 5),
        });
        const player = new FilmstripPlayer({ isSettled: (index) => index >= 40 });
        transport.attach(player);

        transport.fastForward();
        transport.step(1);
        expect(clock.active()).toBe(0);
        expect(player.index).toBe(1);
    });
});
