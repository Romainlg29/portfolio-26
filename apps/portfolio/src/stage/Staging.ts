import { navigate } from "@/router";
import { playCue } from "@/sound/cues";
import { canopy } from "./Canopy";
import { Climb } from "./Climb";
import { type CameraPose, POSE_SIZE } from "./climbPath";
import { ejection, type EjectionMoment, poseEjected } from "./ejection";
import { beginAct, endAct, placeHead, useAct } from "./useAct";

/** What an act moves: the camera, that is held wherever it is put. */
export type Carried = {
  /** Where it is now, as the nine numbers it flies by */
  readonly pose: CameraPose;
  carry: (pose: CameraPose) => void;
};

const SEAT = [0, 1.02, -3.62] as const;
/** From this much of the way in, the raised canopy is out of sight. */
const HEAD_IN_SHARE = 0.8;
/** What is said to who wakes at the desk. */
const SEAT_MISSING = "Seat 1 is missing.";

/** Takes the camera through what the visitor's body does, an act at a time. */
export class Staging {
  protected readonly _camera: Carried;
  protected readonly _climb = new Climb();
  protected readonly _pose: CameraPose = new Float64Array(POSE_SIZE);
  protected _seat: CameraPose | null = null;

  constructor(camera: Carried) {
    this._camera = camera;
  }

  /** Climbs into the seat, or out of it: from wherever the camera is. */
  climb(isIn: boolean, to: CameraPose): void {
    this._climb.start(isIn, this._camera.pose, to);
    beginAct(isIn ? "climbIn" : "climbOut");
  }

  /**
   * Has an act end elsewhere, as the window is another size.
   * @returns False when there is none, and the camera is anyone's
   */
  aimAt(to: CameraPose): boolean {
    if (this._climb.isOn) this._climb.aimAt(to);

    return useAct.getState().act !== null;
  }

  /** Drops what goes on: the camera is taken elsewhere, in the dark or not. */
  leave(): void {
    const isEjected = useAct.getState().act === "ejection";

    this._climb.end();
    ejection.end();
    delete document.documentElement.dataset.rocket;
    this._seat = null;
    if (isEjected) canopy.settle();
    endAct(isEjected ? SEAT_MISSING : null);
  }

  /** To the end of what goes on, for who has seen it. */
  skip(): void {
    if (ejection.isOn) ejection.skip();
    else while (this._climb.isOn) this.update(1);
  }

  /**
   * Moves the camera by a frame of an act.
   * @returns Whether there is one
   * @hot
   */
  update(deltaSeconds: number): boolean {
    if (this._climb.isOn) this._stepClimb(deltaSeconds);
    else if (ejection.isOn) this._stepOut(deltaSeconds);
    else return false;

    return true;
  }

  /** @hot */
  protected _stepClimb(deltaSeconds: number): void {
    const isThere = this._climb.step(deltaSeconds, this._pose);

    this._camera.carry(this._pose);
    placeHead(this._climb.share > HEAD_IN_SHARE);
    if (isThere) this.leave();
  }

  /** @hot */
  protected _stepOut(deltaSeconds: number): void {
    this._seat ??= Float64Array.from(this._camera.pose);

    const moment = ejection.step(deltaSeconds);

    if (moment !== null) this._reach(moment);
    poseEjected(ejection.seconds, this._seat, this._pose);
    this._camera.carry(this._pose);
  }

  protected _reach(moment: EjectionMoment): void {
    const { dataset } = document.documentElement;

    if (moment === "dark") dataset.cut = "";
    if (moment === "awake") navigate("/");
    if (moment !== "rocket") return;

    dataset.rocket = "";
    playCue("ejectionSeat", [...SEAT]);
  }
}
