/** Of its value, a change too small to hear. */
const LEAST_CHANGE = 0.002;
const LEAST_STEP = 1e-5;

/**
 * A number of the sound that follows another without a step, which would be
 * heard as a click. It asks nothing of the browser while the number is still.
 */
export class Glide {
  protected readonly _parameter: AudioParam;
  protected readonly _seconds: number;
  protected _goal: number;

  /** @param seconds For two thirds of a change */
  constructor(parameter: AudioParam, seconds = 0.05) {
    this._parameter = parameter;
    this._seconds = seconds;
    this._goal = parameter.value;
  }

  /** @hot */
  to(value: number, now: number): void {
    const change = Math.abs(value - this._goal);

    if (change <= Math.max(LEAST_STEP, Math.abs(this._goal) * LEAST_CHANGE)) {
      return;
    }

    this._goal = value;
    this._parameter.setTargetAtTime(value, now, this._seconds);
  }
}
