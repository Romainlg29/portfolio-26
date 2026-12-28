import { Quaternion } from "three";
import { type Lean, leanOf, PUSH_METERS } from "@/dogfight/vr/lean";
import { hold, letGo, turnTo } from "@/jet/cockpit/actions";
import { controlNamed } from "@/jet/cockpit/controls";
import { MAXIMUM_THROTTLE } from "@/jet/engines";
import { flight } from "@/jet/settings";
import { BUTTONS, isDown, pulse, thumbOf } from "./gamepad";

/** How fast a thumb moves the throttle, of all it has. */
const THUMB_SHARE_A_SECOND = 0.6;
const GRAB_PULSE = { strength: 0.4, milliseconds: 25 };
/** Less than this and the controls are still where they were. */
const LEAST = 0.004;

type SeatSources = {
  left: XRInputSource | null;
  right: XRInputSource | null;
};

const clampShare = (share: number): number =>
  Math.min(Math.max(share, 0), MAXIMUM_THROTTLE);

/**
 * The parked jet's stick and throttle in the wearer's hands, as in the fight:
 * the right grip takes the one, and the left grip the other, wherever the hands
 * are. The thumbsticks move them too, gripped or not, and the left one the
 * pedals.
 */
export class SeatGrips {
  protected readonly _takenAttitude = new Quaternion();
  protected readonly _attitude = new Quaternion();
  protected readonly _lean: Lean = { pitch: 0, roll: 0 };
  protected readonly _pose = { roll: 0, pitch: 0, yaw: 0 };
  protected _hasStick = false;
  protected _hasThrottle = false;
  protected _isMoving = false;
  /** Where along the jet the lever was taken, and where the lever was */
  protected _takenAlong = 0;
  protected _share = 0;

  /** Whether a hand has its lever, and points at nothing meanwhile. */
  isHolding(hand: "left" | "right"): boolean {
    return hand === "right" ? this._hasStick : this._hasThrottle;
  }

  track(
    frame: XRFrame,
    space: XRReferenceSpace,
    { left, right }: SeatSources,
    seconds: number,
  ): void {
    this._holdStick(this._poseOf(frame, space, right), right);
    this._moveStick(left, right);
    this._holdThrottle(this._poseOf(frame, space, left), left, seconds);
  }

  release(): void {
    if (this._isMoving) letGo();
    this._isMoving = false;
    this._hasStick = false;
    this._hasThrottle = false;
  }

  /** Where a hand is that squeezes its grip, or null for one that does not. */
  protected _poseOf(
    frame: XRFrame,
    space: XRReferenceSpace,
    source: XRInputSource | null,
  ): XRRigidTransform | null {
    if (!source?.gripSpace || !isDown(source, BUTTONS.grip)) return null;

    return frame.getPose(source.gripSpace, space)?.transform ?? null;
  }

  protected _holdStick(
    pose: XRRigidTransform | null,
    source: XRInputSource | null,
  ): void {
    const hadStick = this._hasStick;

    this._hasStick = pose !== null;
    this._lean.pitch = 0;
    this._lean.roll = 0;
    if (!pose) return;

    const { x, y, z, w: real } = pose.orientation;

    this._attitude.set(x, y, z, real);
    if (!hadStick) {
      this._takenAttitude.copy(this._attitude).invert();
      pulse(source, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);
    }
    leanOf(this._attitude, this._takenAttitude, this._lean);
  }

  /** The stick by the hand and its thumb, and the pedals by the other thumb. */
  protected _moveStick(
    left: XRInputSource | null,
    right: XRInputSource | null,
  ): void {
    const across = thumbOf(left, "across");
    const isPedal = Math.abs(across) > Math.abs(thumbOf(left, "down"));
    const roll = this._lean.roll + thumbOf(right, "across");
    const pitch = this._lean.pitch + thumbOf(right, "down");
    const yaw = isPedal ? across : 0;
    const isMoving = this._hasStick || roll !== 0 || pitch !== 0 || yaw !== 0;

    if (isMoving) this._hold(roll, pitch, yaw);
    else if (this._isMoving) letGo();
    this._isMoving = isMoving;
  }

  /** Every move of it draws a screen again: a hand that is still moves nothing. */
  protected _hold(roll: number, pitch: number, yaw: number): void {
    const { _pose: pose } = this;
    const change = Math.max(
      Math.abs(roll - pose.roll),
      Math.abs(pitch - pose.pitch),
      Math.abs(yaw - pose.yaw),
    );

    if (this._isMoving && change < LEAST) return;

    pose.roll = roll;
    pose.pitch = pitch;
    pose.yaw = yaw;
    hold(pose);
  }

  protected _holdThrottle(
    pose: XRRigidTransform | null,
    source: XRInputSource | null,
    seconds: number,
  ): void {
    const down = thumbOf(source, "down");
    const isLever = Math.abs(down) > Math.abs(thumbOf(source, "across"));
    const thumb = isLever ? -down * THUMB_SHARE_A_SECOND * seconds : 0;

    if (pose && !this._hasThrottle) {
      this._takenAlong = pose.position.z;
      this._share = flight.values.throttle;
      pulse(source, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);
    }
    this._hasThrottle = pose !== null;
    if (!pose) {
      if (thumb !== 0) this._setThrottle(flight.values.throttle + thumb);

      return;
    }

    const pushed = (this._takenAlong - pose.position.z) / PUSH_METERS;

    this._share = clampShare(this._share + thumb);
    this._setThrottle(this._share + pushed * MAXIMUM_THROTTLE);
  }

  protected _setThrottle(share: number): void {
    const next = clampShare(share);

    if (Math.abs(next - flight.values.throttle) < LEAST) return;

    turnTo(controlNamed("throttle"), next);
  }
}
