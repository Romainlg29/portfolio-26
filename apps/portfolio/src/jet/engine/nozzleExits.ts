import { default_control_mixing, nozzle_opening } from "@aeronautic/controls";
import type { AfterburnerHandle } from "@aeronautic/afterburner/react";
import type { RefObject } from "react";

/** The model's exits, shut and open, and the least of their moving to see. */
const SHUT_METERS = 0.21;
const OPEN_METERS = 0.36;
const LEAST_OPENING = 0.0015;
const SCHEDULE = default_control_mixing();

/** How wide the petals leave an exit, by what drives them. */
export const exitMeters = (throttle: number): number =>
  SHUT_METERS +
  (OPEN_METERS - SHUT_METERS) * nozzle_opening(throttle, SCHEDULE);

type Nozzle = RefObject<AfterburnerHandle | null>;

/** Runs both plumes at a throttle, each as wide as its petals let it out. */
export class NozzleExits {
  readonly left: Nozzle = { current: null };
  readonly right: Nozzle = { current: null };

  protected readonly _exit = { nozzleRadiusM: 0 };

  /** @hot */
  follow(throttle: number): void {
    const radiusMeters = exitMeters(throttle);
    const isOpening =
      Math.abs(radiusMeters - this._exit.nozzleRadiusM) > LEAST_OPENING;

    if (isOpening) this._exit.nozzleRadiusM = radiusMeters;
    this._run(this.left.current, throttle, isOpening);
    this._run(this.right.current, throttle, isOpening);
  }

  /** @hot */
  protected _run(
    nozzle: AfterburnerHandle | null,
    throttle: number,
    isOpening: boolean,
  ): void {
    if (!nozzle) return;

    nozzle.throttle = throttle;
    if (isOpening) nozzle.updateParams(this._exit);
  }
}
