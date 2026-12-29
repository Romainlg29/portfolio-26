/** What a headset is asked for, and has if it does not say. */
const FRAMES_A_SECOND = 72;
/** How many frames are judged together. */
const JUDGED_FRAMES = 144;
/** The first ones are late for what is still being made, and tell nothing. */
const UNJUDGED_FRAMES = 216;
/** A frame is late from this many times its due on. */
const LATE = 1.4;
/** Of the judged, late now and then is a hitch, and more is too much to draw. */
const MOST_LATE = 20;

/** Has a headset draw less of something from now on. */
export type Saving = () => void;

/**
 * Has a headset draw less, one thing after the other, but only once its frames
 * come late. It does not go back, or it would be seen to come and go.
 */
export class Savings {
  protected readonly _session: XRSession;
  protected readonly _steps: readonly Saving[];
  protected _step = 0;
  protected _last = 0;
  protected _frames = -UNJUDGED_FRAMES;
  protected _late = 0;

  /** @param steps What to save by, the least missed first */
  constructor(session: XRSession, steps: readonly Saving[]) {
    this._session = session;
    this._steps = steps;
  }

  /**
   * Takes in a frame.
   * @hot
   */
  track(milliseconds: number): void {
    const due = 1000 / (this._session.frameRate ?? FRAMES_A_SECOND);
    const isLate = milliseconds - this._last > due * LATE;

    this._last = milliseconds;
    this._frames += 1;
    if (this._frames > 0 && isLate) this._late += 1;
    if (this._frames < JUDGED_FRAMES) return;

    if (this._late > MOST_LATE) this._save();
    this._frames = 0;
    this._late = 0;
  }

  /** @hot */
  protected _save(): void {
    this._steps[this._step]?.();
    this._step += 1;
  }
}
