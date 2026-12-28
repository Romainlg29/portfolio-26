import { Vector3 } from "three";
import type { ShownMissile } from "../combat/ShownFight";
import type { ChasedMissile } from "../scene/MissileCamera";
import type { Subject } from "./ReplayCamera";

/** It is a fifth as long as a jet: it is watched from nearer. */
const MISSILE_SIZE = 0.3;
const JET_SIZE = 1;
/** After it is gone, to see what it did. */
const STAYS_SECONDS = 2.5;
/** How soon the camera draws back from a jet that was hit, and a spent missile's place comes to rest. */
const SETTLES_SECONDS = 0.4;

/** The missile that is watched, and for a moment what is left where it ended. */
export class TrackedMissile implements Subject, ChasedMissile {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  isSeen = false;
  size = MISSILE_SIZE;
  id: number | null = null;

  protected _struck: Subject | null = null;
  protected _goneSeconds = 0;

  get isOver(): boolean {
    return !this.isSeen;
  }

  /** Whether all there was to see of it has been seen. */
  get isDone(): boolean {
    return this.isOver && this._goneSeconds >= STAYS_SECONDS;
  }

  get hasHit(): boolean {
    return this._struck !== null;
  }

  choose(id: number): void {
    this.id = id;
    this.size = MISSILE_SIZE;
    this._struck = null;
    this._goneSeconds = 0;
  }

  /** Takes in whom it hit, to look at once it is gone. */
  strike(struck: Subject): void {
    this._struck = struck;
  }

  /**
   * Goes on by a frame.
   * @param flown The missile, while it is in the air
   * @hot
   */
  follow(flown: ShownMissile | undefined, seconds: number): void {
    this.isSeen = flown !== undefined;
    if (flown) {
      this.position.copy(flown.follower.position);
      this.velocity.copy(flown.follower.velocity);

      return;
    }

    this._goneSeconds += seconds;
    if (this._struck) {
      this.position.copy(this._struck.position);
      this.size +=
        (JET_SIZE - this.size) * (1 - Math.exp(-seconds / SETTLES_SECONDS));

      return;
    }

    this.velocity.multiplyScalar(Math.exp(-seconds / SETTLES_SECONDS));
    this.position.addScaledVector(this.velocity, seconds);
  }
}
