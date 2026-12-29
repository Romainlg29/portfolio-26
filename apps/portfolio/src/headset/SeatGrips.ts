import { Quaternion, Vector3 } from "three";
import { shapeStick } from "@/dogfight/input/Controller";
import { pulse, thumbOf } from "./gamepad";
import { type Held, type Lean, leanOf, PUSH_METERS } from "./lean";

/** How fast a thumb moves the lever that its hand holds, of all it has. */
const THUMB_SHARE_A_SECOND = 0.6;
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
 * at it. The thumbsticks move them too, gripped or not, and the left one
 * the pedals. What the jet does for that is for its owner to say.
 */
export class SeatGrips {
  /** Of the stick and the pedals, each -1 to 1 or a little past it */
  readonly pose = { roll: 0, pitch: 0, yaw: 0 };
  /** Where the hand has the lever, 0 to 1, or null when none holds it */
  leverShare: number | null = null;
  /** How fast a thumb alone moves it, -1 to 1 */
  leverRate = 0;
  protected readonly _takenStick = createHeld();
  protected readonly _lean: Lean = { pitch: 0, roll: 0 };
  protected _hasStick = false;
  protected _takenAlong = 0;
  protected _takenShare = 0;

  /** Whether a hand has its lever, and points at nothing meanwhile. */
  isHolding(side: HandSide): boolean {
    return side === "right" ? this._hasStick : this.leverShare !== null;
  }

  /**
   * Takes in what the hands do.
   * @param lever Where the jet has its lever, 0 to 1
   * @hot
   */
  track({ left, right }: GrippingHands, lever: number, seconds: number): void {
    this._holdStick(right);
    this._moveByThumbs(left.source, right.source);
    this._holdLever(left, lever, seconds);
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
    const isPedal = Math.abs(across) > Math.abs(thumbOf(left, "down"));

    pose.roll = shapeStick(lean.roll) + thumbOf(right, "across");
    pose.pitch = shapeStick(lean.pitch) + thumbOf(right, "down");
    pose.yaw = isPedal ? across : 0;
  }

  /** The lever follows the hand that holds it, and that hand's thumb too. @hot */
  protected _holdLever(
    hand: GrippingHand,
    lever: number,
    seconds: number,
  ): void {
    const { source, place } = hand;
    const down = thumbOf(source, "down");
    const isLever = Math.abs(down) > Math.abs(thumbOf(source, "across"));
    const rate = isLever ? -down : 0;

    if (!this._isGripped(hand)) {
      this.leverShare = null;
      this.leverRate = rate;

      return;
    }
    if (this.leverShare === null) {
      this._takenAlong = place.z;
      this._takenShare = clampShare(lever);
      pulse(source, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);
    }
    this.leverRate = 0;
    this._takenShare = clampShare(
      this._takenShare + rate * THUMB_SHARE_A_SECOND * seconds,
    );
    this.leverShare = clampShare(
      this._takenShare + (this._takenAlong - place.z) / PUSH_METERS,
    );
  }
}
