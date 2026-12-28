import { MathUtils } from "three";

/** Light that is turned up and down, from 0, all out, to 1, all of it. */
export class Dimmer {
  /** Told as it is turned, for who draws only when something moves */
  onTurn: (() => void) | null = null;

  protected _share: number;
  protected _goal: number;
  protected _aSecond = 0;

  constructor(share: number) {
    this._share = share;
    this._goal = share;
  }

  /** How much of the light there is now, which comes and goes softly. */
  get share(): number {
    return MathUtils.smoothstep(this._share, 0, 1);
  }

  /** What it was last turned to. */
  get goal(): number {
    return this._goal;
  }

  /** @param seconds All the way from one end to the other */
  turnTo(goal: number, seconds: number): void {
    this._goal = goal;
    this._aSecond = 1 / seconds;
    this.onTurn?.();
  }

  cutTo(share: number): void {
    this._share = share;
    this._goal = share;
    this.onTurn?.();
  }

  /**
   * Turns it by a frame.
   * @returns Whether it changed
   * @hot
   */
  step(seconds: number): boolean {
    const { _share: before, _goal: goal } = this;
    const most = seconds * this._aSecond;

    this._share += MathUtils.clamp(goal - before, -most, most);

    return this._share !== before;
  }
}
