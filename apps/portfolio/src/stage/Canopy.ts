import {
  CLOSING_SECONDS,
  closingDegrees,
  OPEN_DEGREES,
  OPENING_SECONDS,
  openingDegrees,
  secondsAt,
} from "./canopyCurves";

/** Raised by less than this, it lets nothing of the cockpit be seen. */
const SHUT_DEGREES = 0.01;

/**
 * Where the jet's canopy is, whichever of the jet's models is shown: one that
 * takes another's place finds it as it was, half open too.
 */
export class Canopy {
  degrees = 0;
  /** How many times quicker than by itself: when somebody waits for it */
  pace = 1;

  protected _isOpening = false;
  protected _seconds = CLOSING_SECONDS;

  get isMoving(): boolean {
    return this._seconds < this._length;
  }

  /**
   * Opens it or shuts it, from wherever it is.
   * @returns Whether that changed what it does
   */
  turnTo(isOpen: boolean): boolean {
    if (isOpen === this._isOpening) return false;

    this._isOpening = isOpen;
    this._seconds = this._isAtEnd(isOpen)
      ? this._length
      : this._isAtEnd(!isOpen)
        ? 0
        : secondsAt(this.degrees, isOpen);

    return true;
  }

  /** Puts it where it was going, at once. */
  settle(): void {
    this._seconds = this._length;
    this.degrees = this._isOpening ? OPEN_DEGREES : 0;
  }

  /**
   * Moves it by a frame.
   * @returns Whether it moved
   * @hot
   */
  step(deltaSeconds: number): boolean {
    if (!this.isMoving) return false;

    this._seconds += deltaSeconds * this.pace;
    if (this._seconds >= this._length) this.settle();
    else {
      this.degrees = this._isOpening
        ? openingDegrees(this._seconds)
        : closingDegrees(this._seconds);
    }

    return true;
  }

  protected get _length(): number {
    return this._isOpening ? OPENING_SECONDS : CLOSING_SECONDS;
  }

  protected _isAtEnd(isOpen: boolean): boolean {
    return isOpen ? this.degrees >= OPEN_DEGREES : this.degrees <= SHUT_DEGREES;
  }
}

/** The canopy of the one jet there is. */
export const canopy = new Canopy();
