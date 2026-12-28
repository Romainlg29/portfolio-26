import { Euler, type PerspectiveCamera, Vector3 } from "three";
import type { GroundHeight } from "../../combat/wreckOf";
import type { Staged } from "../ReplayCamera";
import { keepOver, openTo, type Rig } from "./Rig";

const DEGREES = 50;
const RADIANS_A_PIXEL = 0.0032;
const MOST_PITCH_RADIANS = 1.5;
/** As fast as it flies while a key is held, and when it is to hurry. */
const METERS_A_SECOND = 90;
const HURRIES_TIMES = 6;
/** How far a zoom to half of the distance would bring it. */
const ZOOM_METERS = 60;
const LOWEST_METERS = 2;
/** How soon it is as fast as it is to be. */
const FOLLOWS_SECONDS = 0.15;

const looks = new Euler(0, 0, 0, "YXZ");
const goes = new Vector3();

/** Is flown about by the visitor, and stands in the air where they leave it. */
export class FreeRig implements Rig {
  protected readonly _groundHeight: GroundHeight;
  protected readonly _place = new Vector3();
  protected readonly _wanted = new Vector3();
  protected readonly _goes = new Vector3();
  protected _yaw = 0;
  protected _pitch = 0;
  /** What a wheel or two fingers have it go on yet */
  protected _owedMeters = 0;
  protected _isNew = true;

  constructor(groundHeight: GroundHeight) {
    this._groundHeight = groundHeight;
  }

  /** Begins where the camera is just then. */
  cut(): void {
    this._isNew = true;
  }

  turn(rightPixels: number, downPixels: number): void {
    const pitch = this._pitch + downPixels * RADIANS_A_PIXEL;

    this._yaw += rightPixels * RADIANS_A_PIXEL;
    this._pitch = Math.min(
      Math.max(pitch, -MOST_PITCH_RADIANS),
      MOST_PITCH_RADIANS,
    );
  }

  zoom(times: number): void {
    this._owedMeters -= Math.log2(times) * ZOOM_METERS;
  }

  /** Flies to its right, up and ahead from now on, each from -1 to 1. */
  fly(right: number, up: number, ahead: number, isHurried: boolean): void {
    this._wanted
      .set(right, up, -ahead)
      .multiplyScalar(METERS_A_SECOND * (isHurried ? HURRIES_TIMES : 1));
  }

  /** @hot */
  place(
    camera: PerspectiveCamera,
    { own }: Staged,
    _seconds: number,
    handSeconds: number,
  ): void {
    const share = 1 - Math.exp(-handSeconds / FOLLOWS_SECONDS);

    if (this._isNew) this._takeFrom(camera, own.position);
    this._goes.lerp(this._wanted, share);

    const owed = this._owedMeters * share;

    this._owedMeters -= owed;
    looks.set(this._pitch, this._yaw, 0);
    goes.copy(this._goes).multiplyScalar(handSeconds);
    goes.z -= owed;
    this._place.add(goes.applyEuler(looks));
    keepOver(this._place, this._groundHeight, LOWEST_METERS);
    camera.position.subVectors(this._place, own.position);
    camera.quaternion.setFromEuler(looks);
    openTo(camera, DEGREES);
  }

  protected _takeFrom(camera: PerspectiveCamera, middle: Vector3): void {
    looks.setFromQuaternion(camera.quaternion);
    this._yaw = looks.y;
    this._pitch = looks.x;
    this._goes.set(0, 0, 0);
    this._owedMeters = 0;
    this._place.copy(camera.position).add(middle);
    this._isNew = false;
  }
}
