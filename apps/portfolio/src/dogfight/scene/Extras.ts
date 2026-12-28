/** Fewer than `PictureScale` judges by: what is left out first is judged first. */
const FRAMES_TO_JUDGE = 60;
/** Just after a change, and after loading, frames tell nothing. */
const FRAMES_TO_SETTLE = 20;
/** Slower than this is late: a 60 Hz screen, or a quicker one, that hardly misses a frame. */
const SLOW_MILLISECONDS = 18.5;
/** The same for a screen of 50 Hz, or of 48, which can do no better than 20 or so. */
const SLOW_SCREEN_MILLISECONDS = 22;
/** No frame of such a screen is shorter than this. */
const QUICK_MILLISECONDS = 19;
/** So many short frames in a round are no slip of the clock: the screen is a quicker one. */
const QUICK_FRAMES = 6;
/** A tile that is read in holds one frame up, and says little of the others. */
const LONGEST_MILLISECONDS = 50;
/** Longer than this nothing was drawn: another tab, or a stop. */
const PAUSE_MILLISECONDS = 250;
/** Smooth rounds before each time they come: about 2 seconds, then a minute. */
const PATIENCE = [2, 60] as const;

/**
 * Whether there is room for what the picture can do without. It comes only once
 * the frames have kept up, and goes as soon as they do not, before the picture
 * gets any coarser. It comes back once at most, so nothing flickers.
 */
export class Extras {
  protected _isOn = false;
  /** How many times it has come */
  protected _turns = 0;
  protected _smoothRounds = 0;
  protected _frames = -FRAMES_TO_SETTLE;
  protected _milliseconds = 0;
  protected _quickFrames = 0;
  /** Known for good once it was seen: a slow device gives long frames on any screen */
  protected _isQuickScreen = false;

  get isOn(): boolean {
    return this._isOn;
  }

  /**
   * Takes in how long a frame took.
   * @param milliseconds By the screen's own clock, in whole steps of which frames come
   * @param isSharp Whether the picture is as fine as it can be
   * @returns Whether it came or went
   * @hot
   */
  add(milliseconds: number, isSharp: boolean): boolean {
    if (milliseconds > PAUSE_MILLISECONDS) return false;

    this._frames += 1;
    if (this._frames <= 0) return false;

    this._milliseconds += Math.min(milliseconds, LONGEST_MILLISECONDS);
    this._quickFrames += Number(milliseconds < QUICK_MILLISECONDS);
    if (this._frames < FRAMES_TO_JUDGE) return false;

    this._isQuickScreen ||= this._quickFrames >= QUICK_FRAMES;

    const slow = this._isQuickScreen
      ? SLOW_MILLISECONDS
      : SLOW_SCREEN_MILLISECONDS;
    const isLate = this._milliseconds / this._frames > slow;

    this._frames = 0;
    this._milliseconds = 0;
    this._quickFrames = 0;

    return this._isOn ? this._keep(isLate) : this._wait(isLate || !isSharp);
  }

  protected _keep(isLate: boolean): boolean {
    if (isLate) this._turn(false);

    return isLate;
  }

  protected _wait(isInNeed: boolean): boolean {
    const patience = PATIENCE[this._turns];

    if (patience === undefined) return false;

    this._smoothRounds = isInNeed ? 0 : this._smoothRounds + 1;
    if (this._smoothRounds < patience) return false;

    this._turns += 1;
    this._turn(true);

    return true;
  }

  protected _turn(isOn: boolean): void {
    this._isOn = isOn;
    this._smoothRounds = 0;
    this._frames = -FRAMES_TO_SETTLE;
  }
}
