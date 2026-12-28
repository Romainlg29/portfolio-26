import type { Fallen } from "../combat/fallenOf";
import type { GroundHeight } from "../combat/wreckOf";
import type { Recording } from "./Recording";
import {
  AFTERMATH_SECONDS,
  ReplayedFight,
  type ReplayListener,
} from "./ReplayedFight";

/** Slower round the moment itself. */
const SLOW_FROM_SECONDS = -0.9;
const SLOW_UNTIL_SECONDS = 0.7;
const SLOW_PACE = 0.35;

/** Shows the end of a fight again, from what was recorded. */
export class Replay extends ReplayedFight {
  /** The end of this one is what is told */
  victim = this.foe;
  shooter = this.own;

  protected readonly _recording: Recording;
  protected readonly _listener: ReplayListener;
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
    super(groundHeight);
    this._recording = recording;
    this._listener = listener;
  }

  /** From the end, negative before it. */
  get secondsFromEnd(): number {
    return this._seconds - this._recording.endSeconds;
  }

  /** Whether it was shown to its end. */
  get isOver(): boolean {
    return this._hasEnded && this.secondsFromEnd > AFTERMATH_SECONDS;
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
    this._fall(this._fallen, this._listener.onFall);
  }
}
