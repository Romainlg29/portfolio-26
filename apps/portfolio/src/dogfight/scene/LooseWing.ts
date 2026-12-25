import { Group, type Object3D, Quaternion, Vector3 } from "three";
import type { ShownJet } from "../combat/ShownFight";
import type { Wing } from "./breakableJet";

const GRAVITY = 9.80665;
/** It tumbles, and the air soon takes the speed that it had. */
const DRAG = 0.55;
const SPIN_RADIANS_PER_SECOND = 5.5;
const THROWN_METERS_PER_SECOND = 9;
const FALLS_SECONDS = 14;
/** The middle of what breaks off, right of the jet's own. */
const MIDDLE = new Vector3(4.7, -0.15, 4.6);

const thrown = new Vector3();
const turn = new Quaternion();

/** A wing that broke off, on its way down. */
export class LooseWing extends Group {
  protected readonly _middle: Vector3;
  protected readonly _axis: Vector3;
  protected readonly _place = new Vector3();
  protected readonly _flight = new Vector3();
  protected _secondsLeft = 0;

  /** @param parts In the jet's own frame */
  constructor(parts: readonly Object3D[], wing: Wing) {
    super();

    const side = wing === "leftWing" ? -1 : 1;
    const held = new Group();

    this._middle = MIDDLE.clone().setX(MIDDLE.x * side);
    // Its tip goes up and over, and back
    this._axis = new Vector3(0.45, 0.25 * side, side).normalize();
    held.position.copy(this._middle).negate();
    held.add(...parts);
    this.add(held);
    this.visible = false;
  }

  /** Has it leave the jet, from where it was. */
  breakOff({ position, attitude, velocity }: ShownJet): void {
    this._place.copy(this._middle).applyQuaternion(attitude).add(position);
    this.quaternion.copy(attitude);
    thrown
      .set(Math.sign(this._middle.x) * 0.5, 1, 0)
      .applyQuaternion(attitude)
      .multiplyScalar(THROWN_METERS_PER_SECOND);
    this._flight.copy(velocity).add(thrown);
    this._secondsLeft = FALLS_SECONDS;
  }

  /** It is as if it had never been. */
  vanish(): void {
    this._secondsLeft = 0;
    this.visible = false;
  }

  /**
   * @param eye What is at the middle of the picture
   * @hot
   */
  fall(eye: Vector3, seconds: number): void {
    this.visible = this._secondsLeft > 0;
    if (!this.visible) return;

    this._secondsLeft -= seconds;
    this._flight.multiplyScalar(Math.exp(-DRAG * seconds));
    this._flight.y -= GRAVITY * seconds;
    this._place.addScaledVector(this._flight, seconds);
    this.position.subVectors(this._place, eye);
    this.quaternion.multiply(
      turn.setFromAxisAngle(this._axis, SPIN_RADIANS_PER_SECOND * seconds),
    );
  }
}
