import { Quaternion, Vector3 } from "three";

/** How soon the picture is where the numbers are, after they were put right. */
const SETTLES_SECONDS = 0.12;
/** Further off than this it is not a correction but another place. */
const FARTHEST_METERS = 150;

const identity = new Quaternion();
const turn = new Quaternion();

/**
 * Hides that a jet was put right: what is shown stays where it was, and drifts
 * to where the jet really is.
 */
export class Correction {
  protected readonly _offset = new Vector3();
  protected readonly _turn = new Quaternion();

  reset(): void {
    this._offset.set(0, 0, 0);
    this._turn.identity();
  }

  /**
   * Takes in that a jet is somewhere else than it was shown.
   * @hot
   */
  take(
    shownPosition: Vector3,
    shownAttitude: Quaternion,
    position: Vector3,
    attitude: Quaternion,
  ): void {
    this._offset.subVectors(shownPosition, position);
    this._turn
      .copy(shownAttitude)
      .multiply(turn.copy(attitude).invert())
      .normalize();
    if (this._offset.length() > FARTHEST_METERS) this.reset();
  }

  /** @hot */
  fade(seconds: number): void {
    const left = Math.exp(-seconds / SETTLES_SECONDS);

    this._offset.multiplyScalar(left);
    this._turn.slerp(identity, 1 - left);
  }

  /** @hot */
  apply(position: Vector3, attitude: Quaternion): void {
    position.add(this._offset);
    attitude.premultiply(this._turn);
  }
}
