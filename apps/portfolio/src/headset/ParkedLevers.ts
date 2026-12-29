import { hold, letGo, turnTo } from "@/jet/cockpit/actions";
import { controlNamed } from "@/jet/cockpit/controls";
import { MAXIMUM_THROTTLE } from "@/jet/engines";
import { flight } from "@/jet/settings";
import type { Push } from "./ScreenCursor";
import { type GrippingHands, type HandSide, SeatGrips } from "./SeatGrips";

/** How far a thumb alone moves the throttle in a second, of all it has. */
const THUMB_SHARE_A_SECOND = 0.6;
/** Less than this and the controls are still where they were. */
const LEAST = 0.004;

/** Has the parked jet's stick, pedals and throttle go with the hands. */
export class ParkedLevers {
  protected readonly _grips = new SeatGrips();
  /** What the jet was last told */
  protected readonly _told = { roll: 0, pitch: 0, yaw: 0 };
  protected _isMoving = false;

  isHolding(side: HandSide): boolean {
    return this._grips.isHolding(side);
  }

  /** What the thumb on the throttle asks of the screen's cursor. */
  get push(): Push | null {
    return this._grips.push;
  }

  track(hands: GrippingHands, seconds: number): void {
    const grips = this._grips;
    const throttle = flight.values.throttle / MAXIMUM_THROTTLE;

    grips.track(hands, throttle);
    this._moveStick();
    if (grips.leverShare !== null) this._setThrottle(grips.leverShare);
    else if (grips.leverRate !== 0) {
      this._setThrottle(
        throttle + grips.leverRate * THUMB_SHARE_A_SECOND * seconds,
      );
    }
  }

  release(): void {
    if (this._isMoving) letGo();
    this._isMoving = false;
    this._grips.release();
  }

  protected _moveStick(): void {
    const { roll, pitch, yaw } = this._grips.pose;
    const isMoving =
      this._grips.isHolding("right") || roll !== 0 || pitch !== 0 || yaw !== 0;

    if (isMoving) this._hold();
    else if (this._isMoving) letGo();
    this._isMoving = isMoving;
  }

  /** Every move of it draws a screen again: a hand that is still moves nothing. */
  protected _hold(): void {
    const { _told: told } = this;
    const { pose } = this._grips;
    const change = Math.max(
      Math.abs(pose.roll - told.roll),
      Math.abs(pose.pitch - told.pitch),
      Math.abs(pose.yaw - told.yaw),
    );

    if (this._isMoving && change < LEAST) return;

    Object.assign(told, pose);
    hold(told);
  }

  protected _setThrottle(share: number): void {
    const next = Math.min(Math.max(share, 0), 1) * MAXIMUM_THROTTLE;

    if (Math.abs(next - flight.values.throttle) < LEAST) return;

    turnTo(controlNamed("throttle"), next);
  }
}
