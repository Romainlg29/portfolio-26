import type { Vector3 } from "three";
import type { Sky } from "../net/messages";
import { Lightning, type Stroke } from "./lightning";

const SOUND_METERS_PER_SECOND = 335;
/** Where thunder is half as loud as right under it. */
const HALF_METERS = 3200;
/** What should have been heard that long ago is not made up for. */
const LATE_SECONDS = 1;

/** A stroke that is heard just now. */
export type Clap = Readonly<{ stroke: Stroke; share: number }>;

/** The thunder of a fight's lightning, which takes its time to the ear. */
export class Thunder {
  protected readonly _lightning = new Lightning();
  /** Those that are seen, and not heard yet */
  protected readonly _onTheirWay = new Set<Stroke>();
  protected _lastId = -1;
  protected _seconds = 0;

  /**
   * @param seconds Of the fight
   * @returns What arrives since it was asked last, or null
   */
  hear(sky: Sky, seconds: number, eye: Vector3): Clap | null {
    // Another fight has begun
    if (seconds < this._seconds) this._forget();
    this._seconds = seconds;

    const seen = this._lightning.at(sky, seconds);

    if (seen && seen.id !== this._lastId) {
      this._lastId = seen.id;
      this._onTheirWay.add(seen);
    }
    for (const stroke of this._onTheirWay) {
      const meters = Math.hypot(stroke.x - eye.x, eye.y, stroke.z - eye.z);
      const since =
        seconds - stroke.startsAt - meters / SOUND_METERS_PER_SECOND;

      if (since < 0) continue;

      this._onTheirWay.delete(stroke);
      if (since > LATE_SECONDS) continue;

      return { stroke, share: 1 / (1 + (meters / HALF_METERS) ** 2) };
    }

    return null;
  }

  protected _forget(): void {
    this._onTheirWay.clear();
    this._lastId = -1;
  }
}
