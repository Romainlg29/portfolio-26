import { Vector3 } from "three";
import { type ShownFight, ShownJet } from "../combat/ShownFight";
import type { FightEvent, SeenMissile } from "../net/messages";

/** The end of a fight is what is worth seeing again. */
const KEPT_SECONDS = 9;
const FRAMES_A_SECOND = 30;
const MOST_FRAMES = KEPT_SECONDS * FRAMES_A_SECOND;

export type RecordedMissile = {
  id: number;
  kind: SeenMissile["kind"];
  isBurning: boolean;
  readonly position: Vector3;
  readonly velocity: Vector3;
};

export class RecordedFrame {
  seconds = 0;
  readonly own = new ShownJet();
  readonly foe = new ShownJet();
  /** Only the first `count` of them are of this frame */
  readonly missiles: RecordedMissile[] = [];
  count = 0;

  /** @hot */
  take(seconds: number, { own, foe, missiles }: ShownFight): void {
    this.seconds = seconds;
    this.own.copy(own);
    this.foe.copy(foe);
    this.count = 0;
    for (const id of missiles.keys()) {
      const { follower, kind, isBurning } = missiles.get(id)!;
      const kept = (this.missiles[this.count] ??= createMissile());

      kept.id = id;
      kept.kind = kind;
      kept.isBurning = isBurning;
      kept.position.copy(follower.position);
      kept.velocity.copy(follower.velocity);
      this.count += 1;
    }
  }

  /** @hot */
  missileOf(id: number): RecordedMissile | null {
    for (let i = 0; i < this.count; i += 1) {
      if (this.missiles[i]!.id === id) return this.missiles[i]!;
    }

    return null;
  }
}

export const createMissile = (): RecordedMissile => ({
  id: 0,
  kind: "aam_short_range",
  isBurning: false,
  position: new Vector3(),
  velocity: new Vector3(),
});

export type RecordedEvent = { seconds: number; event: FightEvent };

/** The last seconds of a fight, as they were shown: the oldest make way. */
export class Recording {
  protected readonly _frames: RecordedFrame[] = [];
  protected _first = 0;
  protected _seconds = 0;
  protected _untilFrame = 0;
  protected _events: RecordedEvent[] = [];

  get length(): number {
    return this._frames.length;
  }

  get startSeconds(): number {
    return this.length === 0 ? 0 : this.frame(0).seconds;
  }

  get endSeconds(): number {
    return this.length === 0 ? 0 : this.frame(this.length - 1).seconds;
  }

  get events(): readonly RecordedEvent[] {
    return this._events;
  }

  /** The frames in their order, 0 being the oldest that is left. */
  frame(index: number): RecordedFrame {
    return this._frames[(this._first + index) % this._frames.length]!;
  }

  clear(): void {
    this._frames.length = 0;
    this._events = [];
    this._first = 0;
    this._seconds = 0;
    this._untilFrame = 0;
  }

  /** @hot */
  add(fight: ShownFight, seconds: number): void {
    this._seconds += seconds;
    this._untilFrame -= seconds;
    if (this._untilFrame > 0) return;

    this._untilFrame = Math.max(this._untilFrame + 1 / FRAMES_A_SECOND, 0);
    if (this._frames.length < MOST_FRAMES) {
      this._grow(fight);

      return;
    }

    this._frames[this._first]!.take(this._seconds, fight);
    this._first = (this._first + 1) % MOST_FRAMES;
  }

  tell(event: FightEvent): void {
    const { _seconds: seconds } = this;

    this._events = this._events.filter(
      (kept) => seconds - kept.seconds < KEPT_SECONDS,
    );
    this._events.push({ seconds, event });
  }

  protected _grow(fight: ShownFight): void {
    const frame = new RecordedFrame();

    frame.take(this._seconds, fight);
    this._frames.push(frame);
  }
}
