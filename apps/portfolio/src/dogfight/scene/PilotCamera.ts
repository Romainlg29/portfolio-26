import { type PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import {
  buffetOf,
  isWingTooFast,
  roughnessOf,
  stallShareOf,
  strainOf,
} from "./buffet";
import { Jolt } from "./Jolt";

/** The pilot's eye, in the jet's frame. */
export const EYE = new Vector3(0, 1, -3.74);
/** Of the height of the picture, on a wide screen and on an upright one. */
const WIDE_DEGREES = 58;
const TALL_DEGREES = 78;

/** How much of the world the eyes take in from top to bottom, at rest. */
export const wholeDegrees = (aspect: number): number =>
  aspect < 1 ? TALL_DEGREES : WIDE_DEGREES;

/** What pulls the head down into the seat, metres for each g over one. */
const SINK_METERS = 0.006;
const MOST_SINK_METERS = 0.045;
const SINKS_SECONDS = 0.25;
/** What a gust or a buffet lifts the seat by at once, metres for each g. */
const BUMP_METERS = 0.009;
const MOST_BUMP_METERS = 0.012;
const SHAKE_METERS = 0.008;
const GUN_SHAKE_METERS = 0.0025;
/** What the air does to a jet that is faster than its wings bear. */
const OVERSPEED_SHAKE_METERS = 0.005;
/** How fast the eyes go to what they lean in to, a second. */
const ZOOM_RATE = 9;
/** A torn jet buffets as hard as the air presses on it: by its speed squared. */
const TORN_SHAKE_METERS = 0.007;
const TORN_SHAKES_FULLY_SPEED = 300;
/** An engine that runs rough is felt through the seat, more under power. */
const ROUGH_SHAKE_METERS = 0.0022;
/** Wheels that roll fast, and skin that grinds on the runway. */
const ROLL_SHAKE_METERS = 0.0016;
const GRIND_SHAKE_METERS = 0.012;

const place = new Vector3();
const attitude = new Quaternion();

/** Sits the camera in the seat, where the pilot's head is. */
export class PilotCamera {
  protected readonly _combat: Combat;
  protected readonly _isCalm: boolean;
  protected _sink = 0;
  /** The load without its bumps */
  protected _load = 1;
  protected readonly _jolt = new Jolt();
  protected readonly _stops: readonly (() => void)[];
  protected _zoom = 1;

  /** @param isCalm Whether the visitor asked for less movement */
  constructor(combat: Combat, isCalm: boolean) {
    this._combat = combat;
    this._isCalm = isCalm;
    // Health also falls by a fire or a leak, which strike nothing
    this._stops = [
      combat.onEvent((event, { side }) => {
        if (event.type === "hit" && event.on === side) this._jolt.take(event);
      }),
      combat.landing.onThump(({ sinks }) => this._jolt.land(sinks)),
      combat.tears.onTear((tear) => this._jolt.tear(tear)),
    ];
  }

  /** Feels no more hits. */
  free(): void {
    for (const stop of this._stops) stop();
  }

  /**
   * @param eyeSeconds What went by for the eyes, also while the world waits
   * @hot
   */
  place(
    camera: PerspectiveCamera,
    seconds: number,
    eyeSeconds = seconds,
  ): void {
    const { own, head } = this._combat;

    // Whoever moves a head that is worn makes its wearer sick
    if (head.worn) {
      this._jolt.settle();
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
    this._load +=
      (own.loadFactor - this._load) * Math.min(seconds / SINKS_SECONDS, 1);
    if (!this._isCalm) this._shake(place, seconds);

    camera.position.copy(place.applyQuaternion(own.attitude));
    camera.quaternion.copy(attitude.copy(own.attitude).multiply(head.attitude));

    const whole = wholeDegrees(camera.aspect);

    this._zoom +=
      (head.closeness - this._zoom) * Math.min(eyeSeconds * ZOOM_RATE, 1);
    if (Math.abs(head.closeness - this._zoom) < 0.001) {
      this._zoom = head.closeness;
    }

    const degrees = whole / this._zoom;

    if (camera.fov !== degrees) {
      camera.fov = degrees;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  /** @hot */
  protected _shake(eye: Vector3, seconds: number): void {
    const { own, isGunFiring, shown, view, landing } = this._combat;
    const { airframe, damage } = shown.own;
    const speed = Math.min(own.velocity.length() / TORN_SHAKES_FULLY_SPEED, 1);
    const meters =
      stallShareOf(own.angleOfAttackRadians) * SHAKE_METERS +
      Number(isGunFiring) * GUN_SHAKE_METERS +
      landing.rolls * ROLL_SHAKE_METERS +
      landing.grinds * GRIND_SHAKE_METERS +
      Number(isWingTooFast(view)) * OVERSPEED_SHAKE_METERS +
      strainOf(shown.own.health, own.loadFactor) * TORN_SHAKE_METERS +
      buffetOf(airframe, damage) * speed * speed * TORN_SHAKE_METERS +
      roughnessOf(airframe, damage) *
        Math.min(own.throttle, 1) *
        ROUGH_SHAKE_METERS;

    eye.y -= Math.min(
      Math.max((own.loadFactor - this._load) * BUMP_METERS, -MOST_BUMP_METERS),
      MOST_BUMP_METERS,
    );
    eye.x += (Math.random() - 0.5) * meters;
    eye.y += (Math.random() - 0.5) * meters;
    // What is left of the last fight's end is not for the next one
    if (view?.phase !== "live" && view?.phase !== "over") this._jolt.settle();
    this._jolt.shake(eye, seconds);
  }
}
