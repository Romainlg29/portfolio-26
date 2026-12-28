import type { FightEvent } from "../net/messages";
import type { FlyingMissile } from "./Combat";
import { useMissileWatch } from "./useMissileWatch";

/** How long its end is looked at before the pilot is back in the seat. */
const LINGERS_SECONDS = 1.8;
/** How long after it was asked for one may still leave the bay. */
const AWAITS_SECONDS = 1.5;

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
  protected _awaits = 0;
  protected _isHeld = false;

  constructor(missiles: ReadonlyMap<number, FlyingMissile>) {
    this._missiles = missiles;
  }

  /** Goes to the last missile launched, or back to the seat. */
  toggle(): void {
    if (this.watched) this.stop();
    else this._begin(this._newest());
  }

  /** Goes to the last one launched, also if that is just about to be. */
  follow(): void {
    this._awaits = AWAITS_SECONDS;
    this._goToNewest();
  }

  /** Follows one for as long as it is asked to, also one launched meanwhile. */
  hold(isHeld: boolean): void {
    if (!isHeld) {
      this.stop();

      return;
    }

    this._isHeld = true;
    if (!this.watched) this._goToNewest();
  }

  stop(): void {
    this.watched = null;
    this._awaits = 0;
    this._isHeld = false;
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
    if (this._awaits > 0) {
      this._awaits -= seconds;
      this._goToNewest();
    } else if (this._isHeld && !this.watched) this._goToNewest();

    const { watched } = this;

    if (watched && !this._missiles.has(watched.id)) {
      watched.endedSeconds = (watched.endedSeconds ?? 0) + seconds;
      if (watched.endedSeconds > LINGERS_SECONDS) this.watched = null;
    }
    this._tell();
  }

  /** @hot */
  protected _goToNewest(): void {
    const id = this._newest();

    if (id !== null && id !== this.watched?.id) this._begin(id);
  }

  protected _begin(id: number | null): void {
    if (id === null) return;

    this.watched = {
      id,
      missile: this._missiles.get(id)!,
      endedSeconds: null,
      hasHit: null,
    };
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
