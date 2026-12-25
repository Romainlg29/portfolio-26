import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import type { Framing } from "./framing";
import type { Look } from "./look";
import { Spring } from "@/scene/Spring";

const FLIGHT_STIFFNESS = 2.6;
const SWAY_STIFFNESS = 5;
const LOOK_STIFFNESS = 11;
/** How near its goal a flight is as good as there, in metres and degrees. */
const ARRIVED = 0.02;

/** Position, target, field of view, then how far it may lean each way. */
const FOV = 6;
const MOTION = 7;

/** A change of the field of view too small to work it out again. */
const LEAST_DEGREES = 1e-6;
const UP = new Vector3(0, 1, 0);

/** Where each part of a look is in its spring. */
const YAW = 0;
const PITCH = 1;
const ZOOM = 2;

const across = new Vector3();
const up = new Vector3();
const position = new Vector3();
const target = new Vector3();

/** Flies a camera from one framing to the next, swaying with the pointer. */
export class CameraRig {
  /** All of a framing in one spring, so it arrives together */
  protected readonly _flight = new Spring(9, FLIGHT_STIFFNESS);
  protected readonly _sway = new Spring(2, SWAY_STIFFNESS);
  /** How the head is turned: yaw, pitch and zoom */
  protected readonly _look = new Spring(3, LOOK_STIFFNESS);
  protected _hasStarted = false;

  constructor() {
    this._look.goals[ZOOM] = 1;
    this._look.settle();
  }

  /** Whether it is still on its way to its framing. */
  get isFlying(): boolean {
    const { values, goals } = this._flight;

    for (let i = 0; i < values.length; i += 1) {
      if (Math.abs(values[i]! - goals[i]!) > ARRIVED) return true;
    }

    return false;
  }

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

  /** Where it is on its flight: position, target, field of view and lean. */
  get pose(): Float64Array {
    return this._flight.values;
  }

  /**
   * Puts it somewhere for a frame, for who moves it by hand. It still leans
   * and turns its head from there.
   * @hot
   */
  carry(pose: Float64Array): void {
    this._flight.goals.set(pose);
    this._flight.settle();
    this._hasStarted = true;
  }

  /** Leans with the pointer, -1 to 1 each way. */
  sway(swayAcross: number, swayUp: number): void {
    this._sway.goals[0] = swayAcross;
    this._sway.goals[1] = swayUp;
  }

  /** Turns the head, away from the framing's target. */
  look({ yawRadians, pitchRadians, zoom }: Look, isCut = false): void {
    this._look.goals[YAW] = yawRadians;
    this._look.goals[PITCH] = pitchRadians;
    this._look.goals[ZOOM] = zoom;
    if (isCut) this._look.settle();
  }

  /**
   * Moves the camera by a frame.
   * @returns Whether it is still moving
   * @hot
   */
  update(camera: PerspectiveCamera, deltaSeconds: number): boolean {
    const isFlying = this._flight.step(deltaSeconds);
    const isSwaying = this._sway.step(deltaSeconds);
    const isTurning = this._look.step(deltaSeconds);
    const flight = this._flight.values;
    const look = this._look.values;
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

    // Turning the head about the world's up keeps the horizon level
    camera.rotateOnWorldAxis(UP, look[YAW]!);
    camera.rotateX(look[PITCH]!);
    this._widen(camera, flight[FOV]!, look[ZOOM]!);

    return isFlying || isSwaying || isTurning;
  }

  /** @hot */
  protected _widen(camera: PerspectiveCamera, fov: number, zoom: number): void {
    const tangent = Math.tan(MathUtils.degToRad(fov) / 2) / zoom;
    const degrees = MathUtils.radToDeg(Math.atan(tangent)) * 2;

    if (Math.abs(camera.fov - degrees) < LEAST_DEGREES) return;

    camera.fov = degrees;
    camera.updateProjectionMatrix();
  }
}
