import { CameraShake } from "@aeronautic/core";
import type { PerspectiveCamera } from "three";
import type { Dogfight } from "../combat/Dogfight";
import { stormOver } from "../sky/airOf";
import { createFlight, writeFlight } from "./airspeed";

/** Gentle enough to aim: of what a real seat would do to a head. */
const STRENGTH = 0.5;
/** Of a mild day's air, as a root mean square, in m/s. */
const GUSTS = 0.5;
/** What there is more of just over the ground, and gone at this height. */
const LOW_GUSTS = 0.9;
const LOW_UNDER_METERS = 90;
/** And what a storm adds, under its clouds and in them. */
const STORM_GUSTS = 1.4;
/** Steps in which the gusts change: each is a new setting of the shake. */
const GUST_STEP = 0.2;

/** `PilotCamera` shakes for the wing's buffet already, so this does not. */
const airOf = (gustMetersPerSecond: number) => ({
  gustMetersPerSecond,
  buffetRatio: 0,
  strength: STRENGTH,
});

/** Shakes the seat by the air alone, which is rougher near the ground. */
export class Gusts {
  protected readonly _combat: Dogfight["combat"];
  protected readonly _rules: Dogfight["rules"];
  protected readonly _isCalm: boolean;
  protected readonly _flight = createFlight();
  protected readonly _shake = new CameraShake({
    flight: this._flight,
    ...airOf(GUSTS),
  });
  protected _gusts = GUSTS;

  /** @param isCalm Whether the visitor asked for less movement */
  constructor(
    { combat, rules }: Pick<Dogfight, "combat" | "rules">,
    isCalm: boolean,
  ) {
    this._combat = combat;
    this._rules = rules;
    this._isCalm = isCalm;
  }

  /**
   * Moves a camera that `PilotCamera` has just placed.
   * @hot
   */
  shake(camera: PerspectiveCamera, seconds: number): void {
    const { shown, head } = this._combat;

    // Whoever moves a head that is worn makes its wearer sick
    if (this._isCalm || head.worn) return;

    this._feel();
    writeFlight(this._flight, shown.own);
    this._shake.update(seconds);
    this._shake.apply(camera);
    camera.updateMatrixWorld();
  }

  /**
   * Has the gusts be those of the height the jet is at.
   * @hot
   */
  protected _feel(): void {
    const { x, y, z } = this._combat.shown.own.position;
    const height = y - this._rules.groundHeight(x, z);
    const nearness = Math.min(Math.max(1 - height / LOW_UNDER_METERS, 0), 1);
    const wanted =
      GUSTS +
      nearness * LOW_GUSTS +
      stormOver(this._combat.sky, y) * STORM_GUSTS;

    if (Math.abs(wanted - this._gusts) < GUST_STEP) return;

    this._gusts = wanted;
    this._shake.setSettings(airOf(wanted));
  }
}
