import { type PerspectiveCamera, Vector3 } from "three";
import type { GroundHeight } from "../../combat/wreckOf";
import type { Staged } from "../ReplayCamera";
import { keepOver, openTo, type Rig, UP } from "./Rig";

/** It stands as far ahead as the jet flies in this. */
const AHEAD_SECONDS = 2;
/** Beside the way, for a jet to pass and not to hit it. */
const ASIDE_METERS = 26;
/** By turns over the way, with the land behind the jet, and under it. */
const OVER_METERS = 11;
const UNDER_METERS = 7;
const LOWEST_METERS = 4;
/** Once it is so far gone, the next place is taken. */
const GONE_AFTER_SECONDS = 2.2;
/** What the lens has in the picture's height, whether it is near or far. */
const SHOWS_METERS = 30;
const LEAST_DEGREES = 7;
const MOST_DEGREES = 58;

const direction = new Vector3();
const aside = new Vector3();
const target = new Vector3();

/** Stands beside the way, and turns after a jet that comes by. */
export class FlybyRig implements Rig {
  protected readonly _stand = new Vector3();
  protected readonly _groundHeight: GroundHeight;
  protected _side = 1;
  protected _isNew = true;

  constructor(groundHeight: GroundHeight) {
    this._groundHeight = groundHeight;
  }

  cut(): void {
    this._isNew = true;
  }

  /** @hot */
  place(camera: PerspectiveCamera, { subject, own }: Staged): void {
    const { position, velocity, size = 1 } = subject;

    if (this._isNew || this._isGone(position, velocity)) {
      this._takeStand(position, velocity, size);
    }

    const meters = Math.max(this._stand.distanceTo(position), 1);
    const degrees =
      (2 * Math.atan((SHOWS_METERS * size) / meters) * 180) / Math.PI;

    camera.position.subVectors(this._stand, own.position);
    camera.up.copy(UP);
    camera.lookAt(target.subVectors(position, own.position));
    openTo(camera, Math.min(Math.max(degrees, LEAST_DEGREES), MOST_DEGREES));
  }

  /** @hot */
  protected _isGone(position: Vector3, velocity: Vector3): boolean {
    direction.subVectors(position, this._stand);

    const goesAway = direction.dot(velocity) > 0;

    return (
      goesAway && direction.length() > velocity.length() * GONE_AFTER_SECONDS
    );
  }

  /** @hot */
  protected _takeStand(
    position: Vector3,
    velocity: Vector3,
    size: number,
  ): void {
    const over = this._side > 0 ? OVER_METERS : -UNDER_METERS;

    direction.copy(velocity).normalize();
    aside.crossVectors(direction, UP);
    // Straight up or down, any side is as good
    if (aside.lengthSq() < 1e-4) aside.set(1, 0, 0);
    aside.normalize();
    this._stand
      .copy(position)
      .addScaledVector(velocity, AHEAD_SECONDS)
      .addScaledVector(aside, ASIDE_METERS * size * this._side)
      .addScaledVector(UP, over * size);
    keepOver(this._stand, this._groundHeight, LOWEST_METERS);
    this._side = -this._side;
    this._isNew = false;
  }
}
