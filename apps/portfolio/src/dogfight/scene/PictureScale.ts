/** Of the finest picture's width and height, from sharp to coarse. */
const SCALES = [1, 0.85, 0.72, 0.6] as const;
/** Enough frames to tell a slow device from a slow moment. */
const FRAMES_TO_JUDGE = 90;
/** Just after a change the new pictures are made. */
const FRAMES_TO_SETTLE = 20;
/** A 60 Hz screen that now and then misses a frame. */
const SLOW_MILLISECONDS = 19;
/** Longer than this nothing was drawn: another tab, or a stop. */
const PAUSE_MILLISECONDS = 250;
/** A coarser picture has to take at least so much off a frame. */
const HELPS_SHARE = 0.94;
const FIRST_PATIENCE = 8;

/**
 * How finely to draw for the frames to keep up. It draws coarser while they are
 * late, and tries a finer picture again after a while, less and less often.
 * Where a coarser one makes nothing faster, as on a phone that saves its
 * battery at 30 frames a second, the picture stays sharp.
 */
export class PictureScale {
  protected _place = 0;
  protected _frames = -FRAMES_TO_SETTLE;
  protected _milliseconds = 0;
  /** The mean frame before it was made coarser, or null when it was not */
  protected _before: number | null = null;
  protected _isOfNoUse = false;
  protected _smoothRounds = 0;
  protected _patience = FIRST_PATIENCE;

  get scale(): number {
    return SCALES[this._place]!;
  }

  /**
   * Takes in how long a frame took.
   * @returns Whether the scale is another one now
   * @hot
   */
  add(milliseconds: number): boolean {
    if (this._isOfNoUse || milliseconds > PAUSE_MILLISECONDS) return false;

    this._frames += 1;
    if (this._frames <= 0) return false;

    this._milliseconds += milliseconds;
    if (this._frames < FRAMES_TO_JUDGE) return false;

    const mean = this._milliseconds / this._frames;

    this._frames = 0;
    this._milliseconds = 0;

    return this._judge(mean);
  }

  protected _judge(mean: number): boolean {
    const before = this._before;

    this._before = null;
    if (before !== null && mean > before * HELPS_SHARE) {
      this._isOfNoUse = true;

      return this._moveTo(this._place - 1);
    }
    if (mean > SLOW_MILLISECONDS) return this._coarsen(mean);

    this._smoothRounds += 1;
    if (this._place === 0 || this._smoothRounds < this._patience) return false;

    this._patience *= 2;

    return this._moveTo(this._place - 1);
  }

  protected _coarsen(mean: number): boolean {
    this._smoothRounds = 0;
    if (this._place === SCALES.length - 1) return false;

    this._before = mean;

    return this._moveTo(this._place + 1);
  }

  protected _moveTo(place: number): boolean {
    this._place = place;
    this._smoothRounds = 0;
    this._frames = -FRAMES_TO_SETTLE;

    return true;
  }
}
