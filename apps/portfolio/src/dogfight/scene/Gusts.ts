import { CameraShake } from "@aeronautic/core";
import type { PerspectiveCamera } from "three";
import type { Combat } from "../combat/Combat";
import { createFlight, writeFlight } from "./airspeed";

/** Gentle enough to aim: of what a real seat would do to a head. */
const STRENGTH = 0.5;
/** The jet itself moves with the gusts. This is the rattle that comes on top. */
const RATTLE_SHARE = 0.55;
/** Steps in which the gusts change: each is a new setting of the shake. */
const GUST_STEP = 0.2;
/** Metres a second from which a jet on its wheels feels all of the gusts. */
const ROCKS_FULLY_SPEED = 70;

/** `PilotCamera` shakes for the wing's buffet already, so this does not. */
const airOf = (gustMetersPerSecond: number) => ({
  gustMetersPerSecond,
  buffetRatio: 0,
  strength: STRENGTH,
});

/** Rattles the seat by how rough the air is, as the rules have it. */
export class Gusts {
  protected readonly _combat: Combat;
  protected readonly _isCalm: boolean;
  protected readonly _flight = createFlight();
  protected readonly _shake = new CameraShake({
    flight: this._flight,
    ...airOf(0),
  });
  protected _gusts = 0;

  /** @param isCalm Whether the visitor asked for less movement */
  constructor(combat: Combat, isCalm: boolean) {
    this._combat = combat;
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
   * Has the rattle be that of the air the jet is in.
   * @hot
   */
  protected _feel(): void {
    const { shown, own, approach } = this._combat;
    // The ground holds a jet that stands: it rocks the more, the faster it rolls
    const share = approach.isOnGround
      ? Math.min(own.velocity.length() / ROCKS_FULLY_SPEED, 1)
      : 1;
    const wanted = shown.own.gusts * RATTLE_SHARE * share;

    if (Math.abs(wanted - this._gusts) < GUST_STEP) return;

    this._gusts = wanted;
    this._shake.setSettings(airOf(wanted));
  }
}
