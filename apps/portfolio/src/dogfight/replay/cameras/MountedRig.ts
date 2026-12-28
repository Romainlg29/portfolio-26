import { Matrix4, type PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { Staged } from "../ReplayCamera";
import { openTo, type Rig, UP } from "./Rig";

/** Where on a jet, in metres to its right, up and behind, and how far down it looks. */
export type Mount = {
  place: Vector3;
  pitchRadians: number;
  degrees: number;
  /** In place of them on a picture that is higher than wide */
  tall?: Pick<Mount, "place" | "pitchRadians">;
};

/** Over the tail: the back, both wings, and all that is before them. */
export const TAIL: Mount = {
  place: new Vector3(0, 3.4, 12.5),
  pitchRadians: -0.1,
  degrees: 66,
  // Its wings would be cut off
  tall: { place: new Vector3(0, 9, 19), pitchRadians: -0.28 },
};
/** As its pilot has it, with nothing of the jet before it. */
export const NOSE: Mount = {
  place: new Vector3(0, 0.6, -9.5),
  pitchRadians: 0,
  degrees: 62,
};

const RADIANS_A_PIXEL = 0.004;
const MOST_PITCH_RADIANS = 1.35;
const LEAST_DEGREES = 12;
const MOST_DEGREES = 95;
/** How soon a turn of the head is made. */
const FOLLOWS_SECONDS = 0.07;

const RIGHT = new Vector3(1, 0, 0);
const NOWHERE = new Vector3();
const attitude = new Quaternion();
const turn = new Quaternion();
const matrix = new Matrix4();

/** Is bolted to a jet or a missile, and rolls with it. A hand turns its head. */
export class MountedRig implements Rig {
  protected readonly _mount: Mount;
  protected _yaw = 0;
  protected _pitch = 0;
  protected _wantedYaw = 0;
  protected _wantedPitch = 0;
  protected _degrees: number;

  constructor(mount: Mount) {
    this._mount = mount;
    this._degrees = mount.degrees;
  }

  cut(): void {
    this._yaw = 0;
    this._pitch = 0;
    this._wantedYaw = 0;
    this._wantedPitch = 0;
    this._degrees = this._mount.degrees;
  }

  turn(rightPixels: number, downPixels: number): void {
    const pitch = this._wantedPitch + downPixels * RADIANS_A_PIXEL;

    this._wantedYaw += rightPixels * RADIANS_A_PIXEL;
    this._wantedPitch = Math.min(
      Math.max(pitch, -MOST_PITCH_RADIANS),
      MOST_PITCH_RADIANS,
    );
  }

  zoom(times: number): void {
    this._degrees = Math.min(
      Math.max(this._degrees * times, LEAST_DEGREES),
      MOST_DEGREES,
    );
  }

  /** @hot */
  place(
    camera: PerspectiveCamera,
    { subject, own }: Staged,
    _seconds: number,
    handSeconds: number,
  ): void {
    const { tall } = this._mount;
    const isTall = camera.aspect < 1 && tall !== undefined;
    const { place, pitchRadians } = isTall ? tall : this._mount;
    const { position, velocity, size = 1 } = subject;
    const share = 1 - Math.exp(-handSeconds / FOLLOWS_SECONDS);

    this._yaw += (this._wantedYaw - this._yaw) * share;
    this._pitch += (this._wantedPitch - this._pitch) * share;
    if (subject.attitude) attitude.copy(subject.attitude);
    // What only its way is known of looks along it
    else {
      attitude.setFromRotationMatrix(matrix.lookAt(NOWHERE, velocity, UP));
    }

    camera.position
      .copy(place)
      .multiplyScalar(size)
      .applyQuaternion(attitude)
      .add(position)
      .sub(own.position);
    camera.quaternion
      .copy(attitude)
      .multiply(turn.setFromAxisAngle(UP, this._yaw))
      .multiply(turn.setFromAxisAngle(RIGHT, this._pitch + pitchRadians));
    openTo(camera, this._degrees);
  }
}
