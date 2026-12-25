import { Vector3 } from "three";
import {
  type ShownFight,
  ShownJet,
  type ShownMissile,
} from "../combat/ShownFight";
import type { Fallen } from "../combat/fallenOf";
import { type GroundHeight, type Wreck, wreckOf } from "../combat/wreckOf";
import type { FightEvent } from "../net/messages";
import { BLAST_PACE } from "../scene/Effects";
import { particleKinds } from "../scene/kinds";
import type { RecordedFrame, Recording } from "./Recording";

/** After the end, to see the fire. */
const AFTERMATH_SECONDS = 3.2;
/** Slower round the moment itself. */
const SLOW_FROM_SECONDS = -0.9;
const SLOW_UNTIL_SECONDS = 0.7;
const SLOW_PACE = 0.35;
/** What is left of a jet goes on as its fire does. */
const FALLS_BEHIND = particleKinds.fireball.drag;

export type ReplayListener = {
  /** What was in the air before is not of this showing. */
  onCut: () => void;
  onEvent: (event: FightEvent) => void;
  onFall: (wreck: Wreck) => void;
};

type ReplayedMissile = {
  follower: { position: Vector3; velocity: Vector3 };
  isBurning: boolean;
};

/** Shows the end of a fight again, over and over, from what was recorded. */
export class Replay implements ShownFight {
  readonly own = new ShownJet();
  readonly foe = new ShownJet();
  /** The end of this one is what is told */
  victim = this.foe;
  shooter = this.own;

  protected readonly _recording: Recording;
  protected readonly _listener: ReplayListener;
  protected readonly _groundHeight: GroundHeight;
  protected readonly _missiles = new Map<number, ReplayedMissile>();
  protected _fallen: Fallen = { own: false, foe: false };
  protected _seconds = 0;
  protected _frame = 0;
  protected _event = 0;
  protected _hasEnded = false;

  constructor(
    recording: Recording,
    listener: ReplayListener,
    groundHeight: GroundHeight,
  ) {
    this._recording = recording;
    this._listener = listener;
    this._groundHeight = groundHeight;
  }

  get missiles(): ReadonlyMap<number, ShownMissile> {
    return this._missiles;
  }

  /** From the end, negative before it. */
  get secondsFromEnd(): number {
    return this._seconds - this._recording.endSeconds;
  }

  /** @param fallen Who does not come home */
  start(fallen: Fallen): void {
    this._fallen = fallen;
    this.victim = fallen.foe ? this.foe : this.own;
    this.shooter = fallen.foe ? this.own : this.foe;
    this._rewind();
  }

  /**
   * Goes on by a frame.
   * @returns The seconds that went by in it, fewer where it is slow
   * @hot
   */
  advance(seconds: number): number {
    if (this.secondsFromEnd > AFTERMATH_SECONDS) this._rewind();

    const now = this.secondsFromEnd;
    const isSlow = now > SLOW_FROM_SECONDS && now < SLOW_UNTIL_SECONDS;
    const passed = seconds * (isSlow ? SLOW_PACE : 1);

    this._seconds += passed;
    if (this._hasEnded) this._flyOn(passed);
    else this._showMoment();

    return passed;
  }

  protected _rewind(): void {
    this._seconds = this._recording.startSeconds;
    this._frame = 0;
    this._event = 0;
    this._hasEnded = false;
    this._missiles.clear();
    this._listener.onCut();
  }

  /** @hot */
  protected _showMoment(): void {
    const { _recording: recording } = this;
    const last = recording.length - 1;

    while (
      this._frame < last - 1 &&
      recording.frame(this._frame + 1).seconds <= this._seconds
    ) {
      this._frame += 1;
    }

    const before = recording.frame(this._frame);
    const after = recording.frame(Math.min(this._frame + 1, last));
    const length = Math.max(after.seconds - before.seconds, 1e-6);
    const share = Math.min((this._seconds - before.seconds) / length, 1);

    this.own.between(before.own, after.own, share);
    this.foe.between(before.foe, after.foe, share);
    this._showMissiles(before, after, share);
    this._tellEvents(this._seconds);
    if (this.secondsFromEnd >= 0) this._end();
  }

  /** @hot */
  protected _showMissiles(
    before: RecordedFrame,
    after: RecordedFrame,
    share: number,
  ): void {
    for (const id of this._missiles.keys()) {
      if (!before.missileOf(id)) this._missiles.delete(id);
    }
    for (let i = 0; i < before.count; i += 1) {
      const { id, isBurning, position, velocity } = before.missiles[i]!;
      const next = after.missileOf(id);
      const shown = this._missiles.get(id) ?? this._addMissile(id);

      shown.isBurning = isBurning;
      shown.follower.position.copy(position);
      shown.follower.velocity.copy(velocity);
      if (next) shown.follower.position.lerp(next.position, share);
    }
  }

  protected _addMissile(id: number): ReplayedMissile {
    const missile = {
      follower: { position: new Vector3(), velocity: new Vector3() },
      isBurning: false,
    };

    this._missiles.set(id, missile);

    return missile;
  }

  /** @hot */
  protected _tellEvents(untilSeconds: number): void {
    const { events } = this._recording;

    while (
      this._event < events.length &&
      events[this._event]!.seconds <= untilSeconds
    ) {
      const { seconds, event } = events[this._event]!;

      this._event += 1;
      if (seconds >= this._recording.startSeconds) {
        this._listener.onEvent(event);
      }
    }
  }

  protected _end(): void {
    this._hasEnded = true;
    // The last hit is told after the last picture of it
    this._tellEvents(Infinity);
    this._missiles.clear();
    for (const who of ["own", "foe"] as const) {
      const jet = this[who];

      jet.isFiring = false;
      if (!this._fallen[who]) continue;

      const wreck = wreckOf(jet, this._groundHeight);

      this._listener.onFall(wreck);
      jet.isSeen = false;
      jet.position.copy(wreck.position);
      jet.velocity.copy(wreck.velocity).multiplyScalar(BLAST_PACE);
    }
  }

  /** @hot */
  protected _flyOn(seconds: number): void {
    const { own, foe } = this;

    // Where it was, the picture goes on: it does not stop with the jet
    if (!own.isSeen) own.velocity.multiplyScalar(1 - FALLS_BEHIND * seconds);
    if (!foe.isSeen) foe.velocity.multiplyScalar(1 - FALLS_BEHIND * seconds);
    own.position.addScaledVector(own.velocity, seconds);
    foe.position.addScaledVector(foe.velocity, seconds);
  }
}
