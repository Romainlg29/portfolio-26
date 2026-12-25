import type { AfterburnerHandle } from "@aeronautic/afterburner/react";
import type { RefObject } from "react";
import { exitMeters, NOZZLE } from "./nozzle";
import { plumeThrottle } from "./plumePower";

/** The least of the petals' moving to see. */
const LEAST_OPENING = 0.0015;

/** Out of sight, where an engine that is cold has its plume. */
const PUT_AWAY = { position: [0, -500, 0] } as const;
const IN_PLACE = { position: [0, 0, 0] } as const;

/** Runs one plume at a throttle, as wide as its petals let it out. */
export class NozzleExit {
  readonly plume: RefObject<AfterburnerHandle | null> = { current: null };

  protected readonly _exit = { ...NOZZLE, nozzleRadiusMeters: 0 };
  protected _isShown = true;

  /**
   * @param power Of its flame, as it is drawn
   * @param isShown Whether its engine is hot enough to have one
   * @hot
   */
  follow(throttle: number, power: number, isShown: boolean): void {
    const { current: plume } = this.plume;

    if (!plume) return;

    const radiusMeters = exitMeters(throttle);

    plume.throttle = plumeThrottle(throttle, power);
    if (isShown !== this._isShown) {
      this._isShown = isShown;
      plume.setOffset(isShown ? IN_PLACE : PUT_AWAY);
    }
    if (
      Math.abs(radiusMeters - this._exit.nozzleRadiusMeters) <= LEAST_OPENING
    ) {
      return;
    }

    this._exit.nozzleRadiusMeters = radiusMeters;
    plume.setSettings(this._exit);
  }
}

/** The nozzles of both engines. */
export class NozzleExits {
  readonly left = new NozzleExit();
  readonly right = new NozzleExit();
}
