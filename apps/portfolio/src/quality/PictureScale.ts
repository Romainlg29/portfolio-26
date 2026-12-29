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
/** Once may be by chance: frames that got late within a round make a poor mean. */
const MOST_FAILURES = 2;
const FIRST_PATIENCE = 8;

/**
 * Where a device begins: at the finest picture that has no more pixels than it is
 * trusted with, until its frames tell what it can do.
 * @param finest Device pixels a CSS pixel of the finest picture
 * @param trusted The same, of the first one
 */
export const firstPlaceOf = (finest: number, trusted: number): number => {
  const place = SCALES.findIndex((scale) => finest * scale <= trusted);

  return place < 0 ? SCALES.length - 1 : place;
};

/**
 * How finely to draw for the frames to keep up. It draws coarser while they are
 * late, and tries a finer picture after a while, less and less often: also one
 * finer than the first, so a quick phone's gets as sharp as a computer's.
 * Where a coarser one makes nothing faster, as on a phone that saves its
 * battery at 30 frames a second, the picture stays sharp.
 */
export class PictureScale {
  protected readonly _first: number;
  protected readonly _coarsest: number;
  protected _place: number;
  protected _frames = -FRAMES_TO_SETTLE;
  protected _milliseconds = 0;
  /** The mean frame before it was made coarser, or null when it was not */
  protected _before: number | null = null;
  /** How many times a coarser one was no help */
  protected _failures = 0;
  protected _smoothRounds = 0;
  protected _patience = FIRST_PATIENCE;

  /**
   * @param first Its place at first, 0 for the finest: see `firstPlaceOf`
   * @param coarsest The last place that it may come to
   */
  constructor(first = 0, coarsest: number = SCALES.length - 1) {
    this._first = first;
    this._coarsest = Math.max(first, coarsest);
    this._place = first;
  }

  get scale(): number {
    return SCALES[this._place]!;
  }

  /** Whether coarser ones make nothing faster here. */
  protected get _isOfNoUse(): boolean {
    return this._failures >= MOST_FAILURES;
  }

  /** Whether it is finer than at first, and can be coarser again. */
  get isRaised(): boolean {
    return this._place < this._first && !this._isOfNoUse;
  }

  get isLowered(): boolean {
    return this._place > this._first;
  }

  /**
   * Takes in how long a frame took.
   * @param canCoarsen Whether late frames are for it to mend, and not for others
   * @returns Whether the scale is another one now
   * @hot
   */
  add(milliseconds: number, canCoarsen = true): boolean {
    if (this._isOfNoUse || milliseconds > PAUSE_MILLISECONDS) return false;

    this._frames += 1;
    if (this._frames <= 0) return false;

    this._milliseconds += milliseconds;
    if (this._frames < FRAMES_TO_JUDGE) return false;

    const mean = this._milliseconds / this._frames;

    this._frames = 0;
    this._milliseconds = 0;

    return this._judge(mean, canCoarsen);
  }

  protected _judge(mean: number, canCoarsen: boolean): boolean {
    const before = this._before;

    this._before = null;
    if (before !== null && mean > before * HELPS_SHARE) {
      this._failures += 1;

      return this._moveTo(this._place - 1);
    }
    if (mean > SLOW_MILLISECONDS) {
      this._smoothRounds = 0;

      return canCoarsen && this._coarsen(mean);
    }

    this._smoothRounds += 1;
    if (this._place === 0 || this._smoothRounds < this._patience) return false;

    this._patience *= 2;

    return this._moveTo(this._place - 1);
  }

  protected _coarsen(mean: number): boolean {
    if (this._place === this._coarsest) return false;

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
