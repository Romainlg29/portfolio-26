import { type PerspectiveCamera, Vector3 } from "three";
import type { Framing } from "./framing";
import { Spring } from "@/scene/Spring";

const FLIGHT_STIFFNESS = 2.6;
const SWAY_STIFFNESS = 5;

/** Position, target, field of view, then how far it may lean each way. */
const FOV = 6;
const MOTION = 7;

const across = new Vector3();
const up = new Vector3();
const position = new Vector3();
const target = new Vector3();

/** Flies a camera from one framing to the next, swaying with the pointer. */
export class CameraRig {
  /** All of a framing in one spring, so it arrives together */
  protected readonly _flight = new Spring(9, FLIGHT_STIFFNESS);
  protected readonly _sway = new Spring(2, SWAY_STIFFNESS);
  protected _hasStarted = false;

  /** Goes to a framing: from wherever it is now, or at once for a cut. */
  flyTo(framing: Framing, isCut = false): void {
    this._flight.goals.set([
      ...framing.position,
      ...framing.target,
      framing.fov,
      framing.motion.right,
      framing.motion.up,
    ]);

    if (isCut || !this._hasStarted) this._flight.settle();
    this._hasStarted = true;
  }

  /** Leans with the pointer, -1 to 1 each way. */
  sway(swayAcross: number, swayUp: number): void {
    this._sway.goals[0] = swayAcross;
    this._sway.goals[1] = swayUp;
  }

  /**
   * Moves the camera by a frame.
   * @returns Whether it is still moving
   * @hot
   */
  update(camera: PerspectiveCamera, deltaSeconds: number): boolean {
    const isFlying = this._flight.step(deltaSeconds);
    const isSwaying = this._sway.step(deltaSeconds);
    const flight = this._flight.values;
    const sway = this._sway.values;

    position.fromArray(flight, 0);
    target.fromArray(flight, 3);

    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrix();
    across.setFromMatrixColumn(camera.matrix, 0);
    up.setFromMatrixColumn(camera.matrix, 1);
    camera.position
      .addScaledVector(across, sway[0]! * flight[MOTION]!)
      .addScaledVector(up, sway[1]! * flight[MOTION + 1]!);
    camera.lookAt(target);

    if (camera.fov !== flight[FOV]) {
      camera.fov = flight[FOV]!;
      camera.updateProjectionMatrix();
    }

    return isFlying || isSwaying;
  }
}
