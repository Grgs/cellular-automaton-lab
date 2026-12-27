/**
 * The wall's shared clock: one generation number that every board shows.
 *
 * Boards are stepped on demand, so there is no last frame. The run keeps going
 * until every board has settled, rests there briefly, and starts over; with nothing
 * left on screen it skips the rest. When a pattern is about to leave its window and
 * the other boards are nearly done too, it starts over before any board is empty.
 * `findEnd()` looks ahead for that ending. This model owns only the generation and
 * the play/pause state: it does not render or own a timer. The transport calls
 * `advance()` on each clock tick.
 */

export interface FilmstripPlayerState {
    /** The generation on screen. */
    index: number;
    playing: boolean;
    /** The furthest generation reached so far; every one up to it can be scrubbed to. */
    furthest: number;
}

export interface FilmstripPlayerOptions {
    /** Whether nothing new happens on any board from this generation on. */
    isSettled?: (index: number) => boolean;
    /** Whether no board shows a live cell at this generation. */
    isBlank?: (index: number) => boolean;
    /** Whether a board has emptied because its pattern, still going, left the window. */
    hasLeft?: (index: number) => boolean;
    /** Whether a finished run may start over; otherwise it plays on to the limit. */
    canRestart?: () => boolean;
    /** Whether the boards cannot be run past this generation. */
    isStuck?: (index: number) => boolean;
}

/** Where every run ends, settled or not. */
export const LAST_GENERATION = 2000;
/** How many ticks a settled wall rests before it starts over. */
export const SETTLED_TICKS = 8;
/**
 * How soon every board must be done for the first one to leave to end the run.
 * Waves from one seed leave within about 10 generations of each other; Whirlpool's
 * spirals keep turning on some tilings long after they have left others.
 */
export const NEARLY_DONE_TICKS = 16;

export type FilmstripPlayerListener = (state: FilmstripPlayerState) => void;

function clampGeneration(index: number): number {
    return Math.min(LAST_GENERATION, Math.max(0, Math.trunc(index)));
}

export class FilmstripPlayer {
    private indexValue = 0;
    private furthestValue = 0;
    private playingValue = false;
    private heldValue = false;
    private settledTicks = 0;
    private readonly options: FilmstripPlayerOptions;
    private readonly listeners = new Set<FilmstripPlayerListener>();

    constructor(options: FilmstripPlayerOptions = {}) {
        this.options = options;
    }

    get index(): number {
        return this.indexValue;
    }

    get playing(): boolean {
        return this.playingValue;
    }

    get state(): FilmstripPlayerState {
        return {
            index: this.indexValue,
            playing: this.playingValue,
            furthest: this.furthestValue,
        };
    }

    subscribe(listener: FilmstripPlayerListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    play(): void {
        this.settledTicks = 0;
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

    /** Move by `delta` generations, pausing playback for manual control. */
    step(delta = 1): void {
        const isPastEnd = delta > 0 && this.options.isStuck?.(this.indexValue);
        this.seek(isPastEnd ? this.indexValue : this.indexValue + delta);
    }

    seek(index: number): void {
        this.update(clampGeneration(index), false);
    }

    reset(): void {
        this.update(0, false);
    }

    /** Called by the clock once per tick; advances one generation while playing. */
    advance(): void {
        if (!this.playingValue || this.heldValue) {
            return;
        }
        if (this.options.canRestart?.() ?? true) {
            this.settledTicks = this.options.isSettled?.(this.indexValue)
                ? this.settledTicks + 1
                : 0;
            if (
                this.settledTicks >= SETTLED_TICKS ||
                this.indexValue >= LAST_GENERATION ||
                this.staysBlank() ||
                this.endsAt(this.indexValue)
            ) {
                this.settledTicks = 0;
                this.update(0, true);
                return;
            }
        }
        if (this.indexValue >= LAST_GENERATION || this.options.isStuck?.(this.indexValue)) {
            this.setPlaying(false);
            return;
        }
        this.update(this.indexValue + 1, true);
    }

    /**
     * Look ahead for the generation where the run ends: the last one before a
     * pattern leaves, the first of `SETTLED_TICKS` settled ones, or the last one the
     * boards can be run to. Each step checks one generation, so a caller can spread the
     * work over several frames.
     */
    *findEnd(): Generator<void, number, void> {
        let streakStart = this.indexValue;
        for (let index = this.indexValue; index < LAST_GENERATION; index += 1) {
            if (this.options.isStuck?.(index) || this.endsAt(index)) {
                return index;
            }
            if (!(this.options.isSettled?.(index) ?? false)) {
                streakStart = index + 1;
            } else if (index - streakStart + 1 >= SETTLED_TICKS) {
                return streakStart;
            }
            yield;
        }
        return LAST_GENERATION;
    }

    /** Ignore the clock for a moment, e.g. while a stroke is being drawn. */
    hold(held: boolean): void {
        this.heldValue = held;
    }

    /** Whether the next generation has lost a pattern, with the other boards nearly done. */
    private endsAt(index: number): boolean {
        const { hasLeft, isSettled } = this.options;
        // Small windows empty at once; starting over that often would flicker.
        return (
            index >= SETTLED_TICKS &&
            (hasLeft?.(index + 1) ?? false) &&
            (isSettled?.(index + 1 + NEARLY_DONE_TICKS) ?? false)
        );
    }

    /** Whether a rest from here would show only empty boards. */
    private staysBlank(): boolean {
        const { isBlank } = this.options;
        // A run that is over at once would flicker, so it gets the usual rest.
        if (!isBlank || this.indexValue < SETTLED_TICKS) {
            return false;
        }
        for (let ahead = 0; ahead < SETTLED_TICKS; ahead += 1) {
            if (!isBlank(this.indexValue + ahead)) {
                return false;
            }
        }
        return true;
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
        this.furthestValue = Math.max(this.furthestValue, index);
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
