const REST = 1e-4;

/**
 * Values that ease to a goal and can be given another on the way: a critically
 * damped spring, worked out exactly, so it moves the same at any frame rate.
 */
export class Spring {
  readonly values: Float64Array;
  readonly goals: Float64Array;
  /** How quickly it closes in: about 4 / stiffness seconds to be there */
  stiffness: number;

  protected readonly _velocities: Float64Array;

  constructor(size: number, stiffness: number) {
    this.values = new Float64Array(size);
    this.goals = new Float64Array(size);
    this._velocities = new Float64Array(size);
    this.stiffness = stiffness;
  }

  /** Puts it at its goal, still. */
  settle(): void {
    this.values.set(this.goals);
    this._velocities.fill(0);
  }

  /**
   * Moves it by a frame.
   * @returns Whether it is still moving
   * @hot
   */
  step(deltaSeconds: number): boolean {
    const { values, goals, stiffness } = this;
    const velocities = this._velocities;
    const decay = Math.exp(-stiffness * deltaSeconds);
    let isMoving = false;

    for (let i = 0; i < values.length; i += 1) {
      const offset = values[i]! - goals[i]!;
      const slope = velocities[i]! + stiffness * offset;
      const nextOffset = (offset + slope * deltaSeconds) * decay;
      const velocity =
        (velocities[i]! - stiffness * slope * deltaSeconds) * decay;

      if (Math.abs(nextOffset) < REST && Math.abs(velocity) < REST) {
        values[i] = goals[i]!;
        velocities[i] = 0;
      } else {
        values[i] = goals[i]! + nextOffset;
        velocities[i] = velocity;
        isMoving = true;
      }
    }

    return isMoving;
  }
}
