/** A key cap's spring, and how much of its swing it loses. */
const STIFFNESS = 2600;
const DAMPING = 62;
const REST = 1e-3;

/**
 * How far down every key is, 0 to 1, each on a spring of its own that
 * overshoots a little as it comes up. One set of arrays, however many keys.
 */
export class KeySprings {
  readonly depths: Float32Array;
  protected readonly _velocities: Float32Array;
  protected readonly _held: Uint8Array;
  protected _isMoving = false;

  constructor(count: number) {
    this.depths = new Float32Array(count);
    this._velocities = new Float32Array(count);
    this._held = new Uint8Array(count);
  }

  press(index: number): void {
    this._held[index] = 1;
    this._isMoving = true;
  }

  release(index: number): void {
    this._held[index] = 0;
    this._isMoving = true;
  }

  /** Lets go of every key, as when the window loses the keyboard. */
  releaseAll(): void {
    this._held.fill(0);
    this._isMoving = true;
  }

  isHeld(index: number): boolean {
    return this._held[index] === 1;
  }

  /**
   * Moves the keys by a frame, in steps short enough for the spring to hold.
   * @returns Whether any is still moving
   * @hot
   */
  step(deltaSeconds: number): boolean {
    if (!this._isMoving) return false;

    const steps = Math.ceil(deltaSeconds / 0.004);

    for (let i = 0; i < steps; i += 1) {
      this._isMoving = this._advance(deltaSeconds / steps);
    }

    return this._isMoving;
  }

  /** @hot */
  protected _advance(seconds: number): boolean {
    const { depths } = this;
    const velocities = this._velocities;
    let isMoving = false;

    for (let i = 0; i < depths.length; i += 1) {
      const offset = depths[i]! - this._held[i]!;
      const velocity =
        velocities[i]! -
        (STIFFNESS * offset + DAMPING * velocities[i]!) * seconds;

      if (Math.abs(offset) < REST && Math.abs(velocity) < REST * 10) {
        depths[i] = this._held[i]!;
        velocities[i] = 0;
      } else {
        velocities[i] = velocity;
        depths[i] = depths[i]! + velocity * seconds;
        isMoving = true;
      }
    }

    return isMoving;
  }
}
