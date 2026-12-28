import { type PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import type { Airframe } from "../combat/parts";

/** The pilot's eye, in the jet's frame. */
const EYE = new Vector3(0, 1, -3.74);
/** Of the height of the picture, on a wide screen and on an upright one. */
const WIDE_DEGREES = 58;
const TALL_DEGREES = 78;

/** What pulls the head down into the seat, metres for each g over one. */
const SINK_METERS = 0.006;
const MOST_SINK_METERS = 0.045;
const SINKS_SECONDS = 0.25;
/** The air breaks away from the wing before it stalls, and shakes the jet. */
const SHAKES_FROM_RADIANS = 0.3;
const SHAKES_FULLY_RADIANS = 0.42;
const SHAKE_METERS = 0.006;
const GUN_SHAKE_METERS = 0.0025;
/** A torn jet buffets, harder the faster it goes and the more is torn off. */
const TORN_SHAKE_METERS = 0.004;
const TORN_SHAKES_FULLY_SPEED = 250;
/** A hit jolts the head, and dies away. */
const HIT_SHAKE_METERS = 0.03;
const HIT_SECONDS = 0.5;
/** How fast the eyes go to what they lean in to, a second. */
const ZOOM_RATE = 9;

const place = new Vector3();
const attitude = new Quaternion();

/** How much of the jet is gone, counted in parts. */
const missingOf = (airframe: Airframe): number => {
  let missing = 0;

  for (let index = 0; index < airframe.length; index += 1) {
    missing += 1 - airframe[index]!;
  }

  return missing;
};

/** Sits the camera in the seat, where the pilot's head is. */
export class PilotCamera {
  protected readonly _combat: Combat;
  protected readonly _isCalm: boolean;
  protected _sink = 0;
  /** Of the last hit's jolt, what is left, 1 to 0 */
  protected _jolt = 0;
  /** What was missing of the jet when last looked, and how whole it was */
  protected _missing = 0;
  protected _health = 100;
  protected _zoom = 1;

  /** @param isCalm Whether the visitor asked for less movement */
  constructor(combat: Combat, isCalm: boolean) {
    this._combat = combat;
    this._isCalm = isCalm;
  }

  /** @hot */
  place(camera: PerspectiveCamera, seconds: number): void {
    const { own, head } = this._combat;

    // Whoever moves a head that is worn makes its wearer sick
    if (head.worn) {
      head.worn.place(
        camera,
        place.copy(EYE).applyQuaternion(own.attitude),
        own.attitude,
      );

      return;
    }

    const goal = Math.min(
      Math.max((own.loadFactor - 1) * SINK_METERS, -MOST_SINK_METERS),
      MOST_SINK_METERS,
    );

    this._sink += (goal - this._sink) * Math.min(seconds / SINKS_SECONDS, 1);
    place.copy(EYE);
    place.x += head.leanMeters;
    place.y -= this._sink;
    if (!this._isCalm) this._shake(place, seconds);

    camera.position.copy(place.applyQuaternion(own.attitude));
    camera.quaternion.copy(attitude.copy(own.attitude).multiply(head.attitude));

    const whole = camera.aspect < 1 ? TALL_DEGREES : WIDE_DEGREES;

    this._zoom += (head.zoom - this._zoom) * Math.min(seconds * ZOOM_RATE, 1);
    if (Math.abs(head.zoom - this._zoom) < 0.001) this._zoom = head.zoom;

    const degrees = whole / this._zoom;

    if (camera.fov !== degrees) {
      camera.fov = degrees;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  /** @hot */
  protected _shake(eye: Vector3, seconds: number): void {
    const { own, isGunFiring } = this._combat;
    const missing = missingOf(this._combat.shown.own.airframe);

    const { health } = this._combat.shown.own;

    // A hit on the fuselage breaks no part
    if (missing > this._missing || health < this._health) this._jolt = 1;
    else this._jolt = Math.max(this._jolt - seconds / HIT_SECONDS, 0);
    this._missing = missing;
    this._health = health;

    const speed = Math.min(own.velocity.length() / TORN_SHAKES_FULLY_SPEED, 1);
    const stall =
      (own.angleOfAttackRadians - SHAKES_FROM_RADIANS) /
      (SHAKES_FULLY_RADIANS - SHAKES_FROM_RADIANS);
    const meters =
      Math.min(Math.max(stall, 0), 1) * SHAKE_METERS +
      Number(isGunFiring) * GUN_SHAKE_METERS +
      Math.min(missing, 1) * speed * TORN_SHAKE_METERS +
      this._jolt * HIT_SHAKE_METERS;

    eye.x += (Math.random() - 0.5) * meters;
    eye.y += (Math.random() - 0.5) * meters;
  }
}
