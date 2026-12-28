/** Fewer than `PictureScale` judges by: what is left out first is judged first. */
const FRAMES_TO_JUDGE = 60;
/** Just after a change, and after loading, frames tell nothing. */
const FRAMES_TO_SETTLE = 20;
/** A 60 Hz screen that hardly misses a frame. */
const SLOW_MILLISECONDS = 18.5;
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

  get isOn(): boolean {
    return this._isOn;
  }

  /**
   * Takes in how long a frame took.
   * @param isSharp Whether the picture is as fine as it can be
   * @returns Whether it came or went
   * @hot
   */
  add(milliseconds: number, isSharp: boolean): boolean {
    if (milliseconds > PAUSE_MILLISECONDS) return false;

    this._frames += 1;
    if (this._frames <= 0) return false;

    this._milliseconds += Math.min(milliseconds, LONGEST_MILLISECONDS);
    if (this._frames < FRAMES_TO_JUDGE) return false;

    const isLate = this._milliseconds / this._frames > SLOW_MILLISECONDS;

    this._frames = 0;
    this._milliseconds = 0;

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
