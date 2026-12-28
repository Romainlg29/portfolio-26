import { CameraShake } from "@aeronautic/core";
import { type PerspectiveCamera, Quaternion, Vector3 } from "three";
import { isCalm } from "@/scene/isCalm";
import type { Combat } from "../combat/Combat";
import type { Dogfight } from "../combat/Dogfight";
import type { Airframe } from "../combat/parts";
import { createFlight, writeFlight } from "./airspeed";

/** The pilot's eye, in the jet's frame. */
const EYE = new Vector3(0, 1, -3.74);
/** Of the height of the picture, on a wide screen and on an upright one. */
const WIDE_DEGREES = 58;
const TALL_DEGREES = 78;

/** What pulls the head down into the seat, metres for each g over one. */
const SINK_METERS = 0.006;
const MOST_SINK_METERS = 0.045;
const SINKS_SECONDS = 0.25;
/** Gentle enough to aim: of what a real seat would do to a head. */
const SHAKE_STRENGTH = 0.5;
/** The wing buffets in a hard pull, some way before it stalls. */
const BUFFETS_FROM_RADIANS = 0.24;
/** The air's gusts, as a root mean square, in m/s. */
const GUSTS = 0.5;
/** What there is more of just over the ground, and gone at this height. */
const LOW_GUSTS = 0.9;
const LOW_UNDER_METERS = 90;
/** A torn jet is thrown about by the same air, and more so the faster it is. */
const TORN_GUSTS = 2;
/** Steps in which the gusts change: each is a new setting of the shake. */
const GUST_STEP = 0.2;
/** As the server's gun, and what each round does to the seat, in m/s. */
const SECONDS_BETWEEN_ROUNDS = 1 / 28;
const GUN_JOLT = 0.012;
/** A hit throws the whole jet, for as long. */
const HIT_JOLT = 0.45;
const HIT_SECONDS = 0.05;

const place = new Vector3();
const attitude = new Quaternion();
/** To the right, up and back */
const thrown: [number, number, number] = [0, 0, 0];

/** One way or the other, and never hardly at all. */
const eitherWay = (): number =>
  (0.4 + 0.6 * Math.random()) * (Math.random() < 0.5 ? -1 : 1);

/** The shake of a seat in such air. */
const shakeIn = (gustMetersPerSecond: number) => ({
  gustMetersPerSecond,
  buffetOnsetRadians: BUFFETS_FROM_RADIANS,
  strength: SHAKE_STRENGTH,
});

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
  /** Whether the visitor asked for less movement */
  protected readonly _isCalm = isCalm();
  protected _sink = 0;
  /** What was missing of the jet when last looked, and how whole it was */
  protected _missing = 0;
  protected _health = 100;
  protected readonly _rules: Dogfight["rules"];
  protected readonly _flight = createFlight();
  protected readonly _shake = new CameraShake({
    flight: this._flight,
    ...shakeIn(GUSTS),
  });
  protected _gusts = GUSTS;
  protected _untilRound = 0;

  constructor({ combat, rules }: Pick<Dogfight, "combat" | "rules">) {
    this._combat = combat;
    this._rules = rules;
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

    camera.position.copy(place.applyQuaternion(own.attitude));
    camera.quaternion.copy(attitude.copy(own.attitude).multiply(head.attitude));

    const degrees = camera.aspect < 1 ? TALL_DEGREES : WIDE_DEGREES;

    if (camera.fov !== degrees) {
      camera.fov = degrees;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    if (!this._isCalm) this._rattle(camera, seconds);
  }

  /**
   * Shakes the seat, as the air, the wing, the gun and hits do.
   * @hot
   */
  protected _rattle(camera: PerspectiveCamera, seconds: number): void {
    const { own } = this._combat.shown;
    const missing = missingOf(own.airframe);

    // A hit on the fuselage breaks no part
    if (missing > this._missing || own.health < this._health) {
      this._jolt(HIT_JOLT, HIT_SECONDS);
    }
    this._missing = missing;
    this._health = own.health;
    this._recoil(seconds);
    this._feel(own.position, missing);
    writeFlight(this._flight, own);
    this._shake.update(seconds);
    this._shake.apply(camera);
  }

  /** @hot */
  protected _recoil(seconds: number): void {
    this._untilRound = Math.max(this._untilRound - seconds, 0);
    if (!this._combat.isGunFiring || this._untilRound > 0) return;

    this._untilRound = SECONDS_BETWEEN_ROUNDS;
    this._jolt(GUN_JOLT, 0);
  }

  /** @hot */
  protected _jolt(metersPerSecond: number, seconds: number): void {
    for (let axis = 0; axis < thrown.length; axis += 1) {
      thrown[axis] = eitherWay() * metersPerSecond;
    }
    this._shake.jolt(thrown, seconds);
  }

  /**
   * Has the gusts be those of where the jet is, and of what is left of it.
   * @hot
   */
  protected _feel({ x, y, z }: Vector3, missing: number): void {
    const height = y - this._rules.groundHeight(x, z);
    const nearness = Math.min(Math.max(1 - height / LOW_UNDER_METERS, 0), 1);
    const wanted =
      GUSTS + nearness * LOW_GUSTS + Math.min(missing, 1) * TORN_GUSTS;

    if (Math.abs(wanted - this._gusts) < GUST_STEP) return;

    this._gusts = wanted;
    this._shake.setSettings(shakeIn(wanted));
  }
}
