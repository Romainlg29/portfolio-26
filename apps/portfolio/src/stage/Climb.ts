import { canopy } from "./Canopy";
import { type CameraPose, ClimbPath, POSE_SIZE } from "./climbPath";
import { share } from "./curves";

/** Raised by this much, a head goes under it. */
const CLEAR_DEGREES = 25;

/** How long the way is, and how long the canopy needs before one sets off. */
const IN = { waitSeconds: 0.55, seconds: 3.3 };
const OUT = { waitSeconds: 1.3, seconds: 2.7 };

/** The way into the seat or out of it, which can turn back halfway. */
export class Climb {
  isOn = false;

  /** Of the way into the seat, how much is done. */
  get share(): number {
    return this._share;
  }

  protected _isIn = true;
  protected _wait = 0;
  /** Of the way in */
  protected _share = 0;
  protected _path: ClimbPath | null = null;
  protected _outside: CameraPose = new Float64Array(POSE_SIZE);
  protected _seat: CameraPose = new Float64Array(POSE_SIZE);

  /**
   * Sets off.
   * @param from Where the camera is
   * @param to Where it goes: the seat, or beside the jet
   */
  start(isIn: boolean, from: CameraPose, to: CameraPose): void {
    const isTurningBack = this.isOn;

    this._isIn = isIn;
    if (!isTurningBack) this._setOff(from);
    this.aimAt(to);
  }

  /** Changes where it ends, as when the window is resized. */
  aimAt(to: CameraPose): void {
    if (this._isIn) this._seat = to;
    else this._outside = to;
    this._path = new ClimbPath(this._outside, this._seat);
  }

  end(): void {
    this.isOn = false;
    this._path = null;
  }

  /**
   * Goes on by a frame.
   * @param pose Where the camera is, written
   * @returns Whether it is there
   * @hot
   */
  step(deltaSeconds: number, pose: CameraPose): boolean {
    if (this._wait > 0) this._wait -= deltaSeconds;
    else {
      const step = deltaSeconds / (this._isIn ? IN : OUT).seconds;

      this._share = share(this._share + (this._isIn ? step : -step));
    }

    this._path!.read(this._share, pose);

    return this._share === (this._isIn ? 1 : 0);
  }

  protected _setOff(from: CameraPose): void {
    const { waitSeconds } = this._isIn ? IN : OUT;

    this.isOn = true;
    this._share = this._isIn ? 0 : 1;
    this._wait = canopy.degrees >= CLEAR_DEGREES ? 0 : waitSeconds;
    if (this._isIn) this._outside = Float64Array.from(from);
    else this._seat = Float64Array.from(from);
  }
}
