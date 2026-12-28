import type { FightEvent } from "../net/messages";
import type { FlyingMissile } from "./Combat";
import { useMissileWatch } from "./useMissileWatch";

/** How long its end is looked at before the pilot is back in the seat. */
const LINGERS_SECONDS = 1.8;

/** The missile that is followed, and for how long after its end. */
export type Watched = {
  readonly id: number;
  readonly missile: FlyingMissile;
  /** Since it was gone, or null while it flies */
  endedSeconds: number | null;
  /** Null until it is told */
  hasHit: boolean | null;
};

/**
 * Which of the visitor's missiles the picture follows, if it does: the last
 * that was launched, until it is gone. The jet flies on by the same hands.
 */
export class MissileWatch {
  watched: Watched | null = null;

  protected readonly _missiles: ReadonlyMap<number, FlyingMissile>;

  constructor(missiles: ReadonlyMap<number, FlyingMissile>) {
    this._missiles = missiles;
  }

  /** Goes to the last missile launched, or back to the seat. */
  toggle(): void {
    if (this.watched) this.stop();
    else {
      const id = this._newest();

      if (id === null) return;

      this.watched = {
        id,
        missile: this._missiles.get(id)!,
        endedSeconds: null,
        hasHit: null,
      };
      this._tell();
    }
  }

  stop(): void {
    this.watched = null;
    this._tell();
  }

  /** Takes in how it ended. */
  hear(event: FightEvent): void {
    if (event.type === "missileEnded" && event.missile === this.watched?.id) {
      this.watched.hasHit = event.hasHit;
    }
  }

  /** @hot */
  advance(seconds: number): void {
    const { watched } = this;

    if (watched && !this._missiles.has(watched.id)) {
      watched.endedSeconds = (watched.endedSeconds ?? 0) + seconds;
      if (watched.endedSeconds > LINGERS_SECONDS) this.watched = null;
    }
    this._tell();
  }

  /** @hot */
  protected _newest(): number | null {
    let newest: number | null = null;

    for (const id of this._missiles.keys()) {
      if (!this._missiles.get(id)!.isYours) continue;
      if (newest === null || id > newest) newest = id;
    }

    return newest;
  }

  /** @hot */
  protected _tell(): void {
    const canWatch = this._newest() !== null;
    const isWatching = this.watched !== null;
    const before = useMissileWatch.getState();

    if (before.canWatch !== canWatch || before.isWatching !== isWatching) {
      this._say(canWatch, isWatching);
    }
  }

  protected _say(canWatch: boolean, isWatching: boolean): void {
    useMissileWatch.setState({ canWatch, isWatching });
  }
}
