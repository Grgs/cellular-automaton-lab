/**
 * Synchronized playback model for the live side-by-side compare view.
 *
 * The filmstrip engine returns, per tiling, one board state per generation,
 * with every tiling sharing the same frame count. Playback is therefore a
 * single shared index advanced on one clock: rendering `frames[index]` for
 * every tiling keeps them in lockstep. This model owns only that index and the
 * play/pause state -- it does not render or own a timer. The view drives it by
 * calling `advance()` on each clock tick and reads `index` to draw the frame.
 */

export interface FilmstripPlayerState {
    /** Current frame index, always within [0, frameCount - 1] (0 when empty). */
    index: number;
    playing: boolean;
    frameCount: number;
    atEnd: boolean;
    /** Generations keep coming past the last frame instead of looping or stopping. */
    endless: boolean;
}

export interface FilmstripPlayerOptions {
    /** Loop back to the first frame after the last instead of stopping. */
    loop?: boolean;
    /**
     * Frame the loop wraps back to (default 0). Lets a looping run replay only a
     * sub-window (e.g. skip a sparse seed lead-in), so the loop stays lively.
     */
    loopStart?: number;
}

/** Where endless playback pauses; every generation up to here can be scrubbed back to. */
export const MAX_ENDLESS_FRAMES = 2001;

export type FilmstripPlayerListener = (state: FilmstripPlayerState) => void;

function clampIndex(index: number, frameCount: number): number {
    if (frameCount <= 0) {
        return 0;
    }
    if (index < 0) {
        return 0;
    }
    if (index > frameCount - 1) {
        return frameCount - 1;
    }
    return Math.trunc(index);
}

export class FilmstripPlayer {
    private indexValue = 0;
    private playingValue = false;
    private frameCountValue: number;
    /** The frames that loop; endless playback grows `frameCountValue` past it. */
    private readonly loopFrameCount: number;
    private endlessValue = false;
    private heldValue = false;
    private readonly loop: boolean;
    private readonly loopStart: number;
    private readonly listeners = new Set<FilmstripPlayerListener>();

    constructor(frameCount: number, options: FilmstripPlayerOptions = {}) {
        this.frameCountValue = Math.max(0, Math.trunc(frameCount));
        this.loopFrameCount = this.frameCountValue;
        this.loop = options.loop ?? false;
        this.loopStart = Math.max(0, Math.trunc(options.loopStart ?? 0));
    }

    get index(): number {
        return this.indexValue;
    }

    get playing(): boolean {
        return this.playingValue;
    }

    get frameCount(): number {
        return this.frameCountValue;
    }

    get atEnd(): boolean {
        return this.frameLimit === 0 || this.indexValue >= this.frameLimit - 1;
    }

    /** How many frames can be reached, shown yet or not. */
    private get frameLimit(): number {
        return this.endlessValue ? MAX_ENDLESS_FRAMES : this.frameCountValue;
    }

    get state(): FilmstripPlayerState {
        return {
            index: this.indexValue,
            playing: this.playingValue,
            frameCount: this.frameCountValue,
            atEnd: this.atEnd,
            endless: this.endlessValue,
        };
    }

    subscribe(listener: FilmstripPlayerListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    play(): void {
        if (this.frameLimit <= 1) {
            return;
        }
        // Replaying from the end restarts from the first frame.
        if (this.atEnd && !this.loop && !this.endlessValue) {
            this.indexValue = 0;
        }
        this.setPlaying(true);
    }

    pause(): void {
        this.setPlaying(false);
    }

    toggle(): void {
        if (this.playingValue) {
            this.pause();
        } else {
            this.play();
        }
    }

    /** Move by `delta` frames (clamped), pausing playback for manual control. */
    step(delta = 1): void {
        const next = clampIndex(this.indexValue + delta, this.frameLimit);
        this.update(next, false);
    }

    seek(index: number): void {
        this.update(clampIndex(index, this.frameLimit), false);
    }

    reset(): void {
        this.update(0, false);
    }

    /** Called by the clock once per tick; advances one frame while playing. */
    advance(): void {
        if (!this.playingValue || this.heldValue || this.frameLimit <= 1) {
            return;
        }
        if (this.indexValue < this.frameLimit - 1) {
            this.update(this.indexValue + 1, true);
            return;
        }
        if (this.loop && !this.endlessValue) {
            // Wrap to the loop start (clamped) so a sub-window replays cleanly.
            this.update(clampIndex(this.loopStart, this.frameCountValue), true);
            return;
        }
        // Reached the end of a non-looping filmstrip: stop on the last frame.
        this.setPlaying(false);
    }

    /** Ignore the clock for a moment, e.g. while a stroke is being drawn. */
    hold(held: boolean): void {
        this.heldValue = held;
    }

    /** Run on past the last frame, or go back to looping; playback carries on. */
    setEndless(endless: boolean): void {
        if (this.endlessValue === endless) {
            return;
        }
        this.endlessValue = endless;
        if (!endless) {
            this.frameCountValue = this.loopFrameCount;
            this.indexValue = clampIndex(this.indexValue, this.frameCountValue);
        }
        this.notify();
    }

    private setPlaying(playing: boolean): void {
        if (this.playingValue === playing) {
            return;
        }
        this.playingValue = playing;
        this.notify();
    }

    private update(index: number, keepPlaying: boolean): void {
        const changed = index !== this.indexValue || (!keepPlaying && this.playingValue);
        this.indexValue = index;
        if (this.endlessValue) {
            this.frameCountValue = Math.max(this.frameCountValue, index + 1);
        }
        if (!keepPlaying) {
            this.playingValue = false;
        }
        if (changed) {
            this.notify();
        }
    }

    private notify(): void {
        const snapshot = this.state;
        for (const listener of this.listeners) {
            listener(snapshot);
        }
    }
}
