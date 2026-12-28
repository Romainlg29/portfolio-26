/** So near to a thing, a finger's end is on it, and so far it is off again. */
const TOUCHED_METERS = 0.002;
const LIFTED_METERS = 0.012;
/** It comes from before a thing, and not from behind it or out of nowhere. */
const BEFORE_METERS = 0.12;

/**
 * When a finger comes to a thing, and when it leaves it. It has to be lifted a
 * little before it can press again, or a hand that trembles would press twice.
 */
export class Fingertip {
  protected _isBefore = false;
  protected _isDown = false;
  protected _hasLeft = false;

  /** Whether it is on something. */
  get isDown(): boolean {
    return this._isDown;
  }

  /** Whether it was lifted in this frame. */
  get hasLeft(): boolean {
    return this._hasLeft;
  }

  /**
   * Takes in how far it is from what is ahead of it.
   * @param meters Less than nothing for a finger that is in it, or null
   * @returns Whether it has just come to it
   * @hot
   */
  follow(meters: number | null): boolean {
    this._hasLeft = false;
    if (this._isDown) {
      if (meters === null || meters > LIFTED_METERS) {
        this._isDown = false;
        this._hasLeft = true;
        this._isBefore = meters !== null;
      }

      return false;
    }

    const isOn = meters !== null && meters <= TOUCHED_METERS;

    if (isOn && this._isBefore) {
      this._isBefore = false;
      this._isDown = true;

      return true;
    }
    this._isBefore = meters !== null && !isOn && meters < BEFORE_METERS;

    return false;
  }

  /** Is on nothing any more. */
  lift(): void {
    this._isBefore = false;
    this._isDown = false;
    this._hasLeft = false;
  }
}
