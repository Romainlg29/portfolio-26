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

/** Out of sight, where an engine that is cold has its plume. */
const PUT_AWAY = { position: [0, -500, 0] } as const;
const IN_PLACE = { position: [0, 0, 0] } as const;

/** Runs one plume at a throttle, as wide as its petals let it out. */
export class NozzleExit {
  readonly plume: RefObject<AfterburnerHandle | null> = { current: null };

  protected readonly _exit = { nozzleRadiusM: 0 };
  protected _isShown = true;

  /**
   * @param isShown Whether its engine is hot enough to have one
   * @hot
   */
  follow(throttle: number, isShown: boolean): void {
    const { current: plume } = this.plume;

    if (!plume) return;

    const radiusMeters = exitMeters(throttle);

    plume.throttle = throttle;
    if (isShown !== this._isShown) {
      this._isShown = isShown;
      plume.setOffset(isShown ? IN_PLACE : PUT_AWAY);
    }
    if (Math.abs(radiusMeters - this._exit.nozzleRadiusM) <= LEAST_OPENING) {
      return;
    }

    this._exit.nozzleRadiusM = radiusMeters;
    plume.updateParams(this._exit);
  }
}

/** The nozzles of both engines. */
export class NozzleExits {
  readonly left = new NozzleExit();
  readonly right = new NozzleExit();
}
