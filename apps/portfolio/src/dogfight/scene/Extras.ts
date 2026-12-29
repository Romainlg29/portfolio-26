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
/** So much later than late, they all go at once. */
const FAR_TOO_LATE = 1.5;
/** Smooth rounds before each time that one comes: about 2 seconds, then a minute. */
const PATIENCE = [2, 60] as const;

/**
 * For how much of what the picture can do without there is room. One after the
 * other comes, once the frames have kept up, and the last goes first as soon as
 * they do not, before the picture gets any coarser. Each comes back once at most,
 * so nothing flickers.
 */
export class Extras {
  protected readonly _first: number;
  /** Of each, how many times it has come */
  protected readonly _turns: number[];
  protected _level: number;
  protected _isSpared = false;
  protected _smoothRounds = 0;
  protected _frames = -FRAMES_TO_SETTLE;
  protected _milliseconds = 0;
  protected _quickFrames = 0;
  /** Known for good once it was seen: a slow device gives long frames on any screen */
  protected _isQuickScreen = false;

  /**
   * @param first How many there are before anything is known of the frames
   * @param most How many there can be
   */
  constructor(first: number, most: number) {
    this._first = first;
    this._level = first;
    this._turns = Array.from({ length: most }, (_turns, index) =>
      Number(index < first),
    );
  }

  /** How many there are now. */
  get level(): number {
    return this._level;
  }

  /** Whether no other one will come. */
  get isSettled(): boolean {
    return this._patience === undefined;
  }

  /** Has none of them be there, or all begin again as at first. */
  spare(isSpared: boolean): void {
    if (isSpared === this._isSpared) return;

    this._isSpared = isSpared;
    for (let index = 0; index < this._turns.length; index += 1) {
      this._turns[index] = Number(index < this._first);
    }
    this._moveTo(isSpared ? 0 : this._first);
  }

  /**
   * Takes in how long a frame took.
   * @param milliseconds By the screen's own clock, in whole steps of which frames come
   * @param isSharp Whether the picture is no coarser than it was at first
   * @returns Whether one came or went
   * @hot
   */
  add(milliseconds: number, isSharp: boolean): boolean {
    if (this._isSpared || milliseconds > PAUSE_MILLISECONDS) return false;

    this._frames += 1;
    if (this._frames <= 0) return false;

    this._milliseconds += Math.min(milliseconds, LONGEST_MILLISECONDS);
    this._quickFrames += Number(milliseconds < QUICK_MILLISECONDS);
    if (this._frames < FRAMES_TO_JUDGE) return false;

    this._isQuickScreen ||= this._quickFrames >= QUICK_FRAMES;

    const slow = this._isQuickScreen
      ? SLOW_MILLISECONDS
      : SLOW_SCREEN_MILLISECONDS;
    const lateness = this._milliseconds / this._frames / slow;

    this._frames = 0;
    this._milliseconds = 0;
    this._quickFrames = 0;
    if (lateness > 1 && this._level > 0) return this._drop(lateness);

    return this._wait(lateness > 1 || !isSharp);
  }

  /** Smooth rounds before the next one comes, or undefined if none does. */
  protected get _patience(): number | undefined {
    const turns = this._turns[this._level];

    return turns === undefined || this._isSpared ? undefined : PATIENCE[turns];
  }

  protected _drop(lateness: number): boolean {
    this._moveTo(lateness > FAR_TOO_LATE ? 0 : this._level - 1);

    return true;
  }

  protected _wait(isInNeed: boolean): boolean {
    const { _patience: patience } = this;

    if (patience === undefined) return false;

    this._smoothRounds = isInNeed ? 0 : this._smoothRounds + 1;
    if (this._smoothRounds < patience) return false;

    this._turns[this._level]! += 1;
    this._moveTo(this._level + 1);

    return true;
  }

  protected _moveTo(level: number): void {
    this._level = level;
    this._smoothRounds = 0;
    this._milliseconds = 0;
    this._quickFrames = 0;
    this._frames = -FRAMES_TO_SETTLE;
  }
}
