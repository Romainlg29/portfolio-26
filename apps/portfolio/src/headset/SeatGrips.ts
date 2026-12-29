import { Quaternion, Vector3 } from "three";
import { shapeStick } from "@/dogfight/input/Controller";
import { pulse, thumbOf } from "./gamepad";
import type { Push } from "./ScreenCursor";
import { type Held, type Lean, leanOf, PUSH_METERS } from "./lean";

const GRAB_PULSE = { strength: 0.4, milliseconds: 25 } as const;

export type HandSide = "left" | "right";

/** What of a hand the grips go by. */
export type GrippingHand = Readonly<Held> & {
  source: XRInputSource | null;
  isTracked: boolean;
  /** Whether its grip is closed */
  isSqueezed: boolean;
  /** Whether it closed on something else than its lever, or on nothing */
  isTaken: boolean;
};

export type GrippingHands = Readonly<Record<HandSide, GrippingHand>>;

const clampShare = (share: number): number => Math.min(Math.max(share, 0), 1);

const createHeld = (): Held => ({
  place: new Vector3(),
  attitude: new Quaternion(),
});

/**
 * The jet's stick and throttle in the wearer's hands, in the hangar and in the
 * air: the right grip takes the one, and the left grip the other, where the hand is
 * at it. The thumbsticks move them too, and the left one the pedals. That of a hand
 * on the throttle has the screen's cursor instead (`ScreenCursor`), and the pedals
 * are then for the thumb on the stick, whose hand rolls already. What the jet does
 * for that is for its owner to say.
 */
export class SeatGrips {
  /** Of the stick and the pedals, each -1 to 1 or a little past it */
  readonly pose = { roll: 0, pitch: 0, yaw: 0 };
  /** Where the hand has the lever, 0 to 1, or null when none holds it */
  leverShare: number | null = null;
  /** How fast a thumb alone moves it, -1 to 1 */
  leverRate = 0;
  protected readonly _push = { across: 0, down: 0 };
  protected readonly _takenStick = createHeld();
  protected readonly _lean: Lean = { pitch: 0, roll: 0 };
  protected _hasStick = false;
  protected _takenAlong = 0;
  protected _takenShare = 0;

  /** Whether a hand has its lever, and points at nothing meanwhile. */
  isHolding(side: HandSide): boolean {
    return side === "right" ? this._hasStick : this.leverShare !== null;
  }

  /** Which way the thumb of the hand on the throttle pushes, or null without one. */
  get push(): Push | null {
    return this.leverShare === null ? null : this._push;
  }

  /**
   * Takes in what the hands do.
   * @param lever Where the jet has its lever, 0 to 1
   * @hot
   */
  track({ left, right }: GrippingHands, lever: number): void {
    this._holdStick(right);
    this._holdLever(left, lever);
    this._moveByThumbs(left.source, right.source);
  }

  release(): void {
    this._hasStick = false;
    this.leverShare = null;
    this.leverRate = 0;
    this.pose.roll = 0;
    this.pose.pitch = 0;
    this.pose.yaw = 0;
  }

  /** @hot */
  protected _isGripped({
    isTracked,
    isSqueezed,
    isTaken,
  }: GrippingHand): boolean {
    return isTracked && !isTaken && isSqueezed;
  }

  /** @hot */
  protected _holdStick(hand: GrippingHand): void {
    const { _takenStick: taken, _lean: lean } = this;
    const hadStick = this._hasStick;

    // One that is out of sight for a moment holds it as it last did
    if (hadStick && hand.source && hand.isSqueezed && !hand.isTracked) return;

    this._hasStick = this._isGripped(hand);
    lean.pitch = 0;
    lean.roll = 0;
    if (!this._hasStick) return;
    if (!hadStick) {
      taken.place.copy(hand.place);
      taken.attitude.copy(hand.attitude).invert();
      pulse(hand.source, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);
    }
    leanOf(hand, taken, lean);
  }

  /**
   * A thumb that pushes the lever also slips aside: only the way it goes most
   * counts, or each change of speed would turn the nose.
   * @hot
   */
  protected _moveByThumbs(
    left: XRInputSource | null,
    right: XRInputSource | null,
  ): void {
    const { pose, _lean: lean } = this;
    const across = thumbOf(left, "across");
    const down = thumbOf(left, "down");
    const isPedal = Math.abs(across) > Math.abs(down);
    const hasLever = this.leverShare !== null;
    const aside = thumbOf(right, "across");

    this._push.across = across;
    this._push.down = down;
    this.leverRate = hasLever || isPedal ? 0 : -down;
    pose.roll = shapeStick(lean.roll) + (this._hasStick ? 0 : aside);
    pose.pitch = shapeStick(lean.pitch) + thumbOf(right, "down");
    pose.yaw =
      (hasLever || !isPedal ? 0 : across) + (this._hasStick ? aside : 0);
  }

  /** The lever follows the hand that holds it. @hot */
  protected _holdLever(hand: GrippingHand, lever: number): void {
    const { source, place, isSqueezed, isTracked } = hand;
    const hadLever = this.leverShare !== null;

    // One that is out of sight, as low as it is, still holds it
    if (hadLever && source && isSqueezed && !isTracked) return;
    if (!this._isGripped(hand)) {
      this.leverShare = null;

      return;
    }
    if (!hadLever) {
      this._takenAlong = place.z;
      this._takenShare = clampShare(lever);
      pulse(source, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);
    }
    this.leverShare = clampShare(
      this._takenShare + (this._takenAlong - place.z) / PUSH_METERS,
    );
  }
}
