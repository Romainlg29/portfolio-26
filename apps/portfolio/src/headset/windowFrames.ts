/**
 * As often as the headset draws. The page draws by these frames too, and nothing
 * else holds it back: any more and the graphics card is given pictures faster than
 * it draws them.
 */
const STEP_MILLISECONDS = 1000 / 72;
/**
 * Where the page draws nothing any more, and only what is made for the headset waits
 * by them, some hundred times: it is in the dark for as long.
 */
const HURRIED_MILLISECONDS = 4;

type Waiting = Map<number, FrameRequestCallback>;

/** What of the window waits, as it has it itself. */
type Own = Pick<
  Window,
  | "requestAnimationFrame"
  | "cancelAnimationFrame"
  | "setTimeout"
  | "clearTimeout"
>;

const ownOf = (page: Own): Own => ({
  requestAnimationFrame: page.requestAnimationFrame,
  cancelAnimationFrame: page.cancelAnimationFrame,
  setTimeout: page.setTimeout,
  clearTimeout: page.clearTimeout,
});

/**
 * Has what waits for the window's next frame go on while a headset is worn. It
 * stops the window's frames then, and may take its timers for those of a page that
 * is out of sight, which go once a second. Three waits by both, some hundred times,
 * as it makes its shaders: the headset stayed black for as long.
 *
 * Until the headset draws, messages that the page sends to itself are the clock, as
 * nothing slows them. From then on each of its frames is one of the window's.
 */
export class WindowFrames {
  protected _page: Window | null = null;
  protected _own: Own | null = null;
  protected _isHeld = false;
  protected _waiting: Waiting = new Map();
  /** What is only to come after all else that is to be done now */
  protected _soon: Waiting = new Map();
  /** Emptied while they are run, as those may ask for the next one */
  protected _due: Waiting = new Map();
  /** The window's own numbers of what waits for it, by ours */
  protected readonly _asked = new Map<number, number>();
  /** Below zero, where the window has none of its own */
  protected _last = 0;
  protected _clock: MessageChannel | null = null;
  protected _ranAt = 0;
  protected _stepMilliseconds = STEP_MILLISECONDS;

  /** From now on it knows who waits, for `hold` to leave none of them behind. */
  watch(): void {
    // Somebody else may have put theirs over ours: that is no reason to do so again
    if (this._page === window) return;

    this._page = window;
    this._own = ownOf(window);
    window.requestAnimationFrame = this._request;
    window.cancelAnimationFrame = this._cancel;
    window.setTimeout = this._delay as typeof window.setTimeout;
    window.clearTimeout = this._stopDelay as typeof window.clearTimeout;
  }

  /** The headset stops the window's frames from here on. */
  hold(): void {
    this.watch();
    if (this._isHeld) return;

    this._isHeld = true;
    for (const own of this._asked.values()) {
      this._own!.cancelAnimationFrame.call(window, own);
    }
    this._asked.clear();
    this._clock = new MessageChannel();
    this._clock.port1.addEventListener("message", this._tick);
    this._clock.port1.start();
    this._clock.port2.postMessage(null);
  }

  /** The page draws no more: what still waits is all for the headset. */
  hurry(): void {
    this._stepMilliseconds = HURRIED_MILLISECONDS;
  }

  /**
   * One frame, of the headset. Its own are the clock from here on.
   * @hot
   */
  run(milliseconds: number): void {
    if (!this._isHeld) return;

    if (this._clock) this._stopClock();
    this._runSoon(milliseconds);
    this._runFrame(milliseconds);
  }

  /** The window has its frames back, and with them all that still waits. */
  release(): void {
    if (!this._isHeld) return;

    this._isHeld = false;
    this._stepMilliseconds = STEP_MILLISECONDS;
    this._stopClock();
    for (const [handle, callback] of [...this._waiting, ...this._soon]) {
      this._ask(handle, callback);
    }
    this._soon.clear();
  }

  protected _stopClock(): void {
    this._clock?.port1.close();
    this._clock = null;
  }

  protected readonly _tick = (): void => {
    const now = performance.now();

    this._runSoon(now);
    if (now - this._ranAt >= this._stepMilliseconds) {
      this._runFrame(now);
      // From its end: one that took long leaves the page time for all else
      this._ranAt = performance.now();
    }
    this._clock?.port2.postMessage(null);
  };

  /** @hot */
  protected _runFrame(milliseconds: number): void {
    const { _waiting: due, _due: empty } = this;

    this._waiting = empty;
    this._due = due;
    this._runAll(due, milliseconds);
  }

  /** @hot */
  protected _runSoon(milliseconds: number): void {
    if (this._soon.size === 0) return;

    const { _soon: due, _due: empty } = this;

    this._soon = empty;
    this._due = due;
    this._runAll(due, milliseconds);
  }

  /** @hot */
  protected _runAll(due: Waiting, milliseconds: number): void {
    for (const callback of due.values()) {
      try {
        callback(milliseconds);
      } catch (error) {
        // The others are not to wait for ever because of it
        reportError(error);
      }
    }
    due.clear();
  }

  /** Waits for a frame of the window's own. */
  protected _ask(handle: number, callback: FrameRequestCallback): void {
    const own = this._own!.requestAnimationFrame.call(window, (time) => {
      this._asked.delete(handle);
      this._waiting.delete(handle);
      callback(time);
    });

    this._waiting.set(handle, callback);
    this._asked.set(handle, own);
  }

  protected _forget(handle: number): void {
    this._waiting.delete(handle);
    this._soon.delete(handle);
    this._due.delete(handle);
  }

  protected readonly _request = (callback: FrameRequestCallback): number => {
    this._last -= 1;
    if (this._isHeld) this._waiting.set(this._last, callback);
    else this._ask(this._last, callback);

    return this._last;
  };

  protected readonly _cancel = (handle: number): void => {
    const own = handle < 0 ? this._asked.get(handle) : handle;

    this._forget(handle);
    this._asked.delete(handle);
    if (own !== undefined) this._own!.cancelAnimationFrame.call(window, own);
  };

  /** What is to be done at once is, and not a second later. */
  protected readonly _delay = (
    work: TimerHandler,
    milliseconds?: number,
    ...given: unknown[]
  ): number => {
    if (
      this._isHeld &&
      (milliseconds ?? 0) <= 0 &&
      typeof work === "function"
    ) {
      this._last -= 1;
      this._soon.set(this._last, () => void Reflect.apply(work, window, given));

      return this._last;
    }

    return Reflect.apply(this._own!.setTimeout, window, [
      work,
      milliseconds,
      ...given,
    ]) as number;
  };

  protected readonly _stopDelay = (handle?: number): void => {
    if (handle !== undefined && handle < 0) this._cancel(handle);
    else this._own!.clearTimeout.call(window, handle);
  };
}

export const windowFrames = new WindowFrames();
