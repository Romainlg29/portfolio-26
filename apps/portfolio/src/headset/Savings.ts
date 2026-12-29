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
/** After so many smooth judgements, a minute, the last saving is tried without. */
const FIRST_PATIENCE = 30;
/** On a low battery, the share of the savings that are made anyway. */
const SPARED_SHARE = 1 / 3;
/** Of the judged, late now and then is a hitch, and more is too much to draw. */
const MOST_LATE = 20;

/** Has a headset draw less of something, or as much as before again. */
export type Saving = (isSaved: boolean) => void;

/**
 * Has a headset draw less, one thing after the other, but only once its frames
 * come late. What was saved is tried again after a while, each time after twice as
 * long, or it would be seen to come and go. On a low battery the first ones are
 * made anyway. Only
 * where all of it is no help is all of it given back: the frames are then late
 * for something else, and a poor picture would be for nothing.
 */
export class Savings {
  protected readonly _session: XRSession;
  protected readonly _steps: readonly Saving[];
  protected readonly _isBatteryLow: () => boolean;
  protected _step = 0;
  protected _smoothJudgements = 0;
  protected _patience = FIRST_PATIENCE;
  protected _isGivenBack = false;
  protected _last = 0;
  protected _frames = -UNJUDGED_FRAMES;
  protected _late = 0;
  protected _lateJudgements = 0;

  /** @param steps What to save by, the least missed first */
  constructor(
    session: XRSession,
    steps: readonly Saving[],
    isBatteryLow: () => boolean = () => false,
  ) {
    this._isBatteryLow = isBatteryLow;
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

    const isTooLate = this._late > MOST_LATE;

    this._lateJudgements = isTooLate ? this._lateJudgements + 1 : 0;
    this._smoothJudgements = isTooLate ? 0 : this._smoothJudgements + 1;
    this._frames = 0;
    this._late = 0;
    this._settle();
  }

  /** Saves by one more, or by one less, if it is time to. @hot */
  protected _settle(): void {
    const least = this._isBatteryLow()
      ? Math.ceil(this._steps.length * SPARED_SHARE)
      : 0;

    if (this._step < least || this._lateJudgements >= JUDGEMENTS) {
      this._lateJudgements = 0;
      this._smoothJudgements = 0;
      this._save();
    } else if (this._step > least && this._smoothJudgements >= this._patience) {
      this._smoothJudgements = 0;
      this._patience *= 2;
      this._step -= 1;
      this._steps[this._step]!(false);
    }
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
