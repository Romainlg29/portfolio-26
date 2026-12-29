/** What a headset is asked for, and has if it does not say. */
const FRAMES_A_SECOND = 72;
/** How many frames are judged together. */
const JUDGED_FRAMES = 144;
/** What is late for so many judgements in a row is no land that loads. */
const JUDGEMENTS = 3;
/** The first ones are late for what is still being made, and tell nothing. */
const UNJUDGED_FRAMES = 216;
/** A frame is late from this many times its due on. */
const LATE = 1.4;
/** Of the judged, late now and then is a hitch, and more is too much to draw. */
const MOST_LATE = 20;

/** Has a headset draw less of something, or as much as before again. */
export type Saving = (isSaved: boolean) => void;

/**
 * Has a headset draw less, one thing after the other, but only once its frames
 * come late. What was saved stays so, or it would be seen to come and go. Only
 * where all of it is no help is all of it given back: the frames are then late
 * for something else, and a poor picture would be for nothing.
 */
export class Savings {
  protected readonly _session: XRSession;
  protected readonly _steps: readonly Saving[];
  protected _step = 0;
  protected _isGivenBack = false;
  protected _last = 0;
  protected _frames = -UNJUDGED_FRAMES;
  protected _late = 0;
  protected _lateJudgements = 0;

  /** @param steps What to save by, the least missed first */
  constructor(session: XRSession, steps: readonly Saving[]) {
    this._session = session;
    this._steps = steps;
  }

  /** How many of its steps it saves by now, or -1 once none was any help. */
  get count(): number {
    return this._isGivenBack ? -1 : this._step;
  }

  /**
   * Takes in a frame.
   * @hot
   */
  track(milliseconds: number): void {
    if (this._isGivenBack) return;

    const due = 1000 / (this._session.frameRate ?? FRAMES_A_SECOND);
    const isLate = milliseconds - this._last > due * LATE;

    this._last = milliseconds;
    this._frames += 1;
    if (this._frames > 0 && isLate) this._late += 1;
    if (this._frames < JUDGED_FRAMES) return;

    this._lateJudgements =
      this._late > MOST_LATE ? this._lateJudgements + 1 : 0;
    this._frames = 0;
    this._late = 0;
    if (this._lateJudgements < JUDGEMENTS) return;

    this._lateJudgements = 0;
    this._save();
  }

  /** @hot */
  protected _save(): void {
    if (this._step < this._steps.length) {
      this._steps[this._step]!(true);
      this._step += 1;

      return;
    }

    this._isGivenBack = true;
    for (let step = this._steps.length - 1; step >= 0; step -= 1) {
      this._steps[step]!(false);
    }
  }
}
