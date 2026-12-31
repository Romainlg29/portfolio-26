import type { Vector3 } from "three";

const RADIANS_A_PIXEL = 0.005;
/** Straight above there would be no side to stand on. */
const MOST_PITCH_RADIANS = 1.45;
const LEAST_METERS = 12;
const MOST_METERS = 20_000;
/** How soon it is where a hand has put it. */
const FOLLOWS_SECONDS = 0.07;

/** From what is in the middle: which way round, how high, and how far. */
export type OrbitPose = { yaw: number; pitch: number; meters: number };

/** Where the visitor's hand holds a camera, round what is in the middle. */
export class Orbit {
  protected _yaw = 0;
  protected _pitch = 0;
  protected _meters = LEAST_METERS;
  protected _wantedYaw = 0;
  protected _wantedPitch = 0;
  protected _wantedMeters = LEAST_METERS;

  /**
   * Begins from where the camera is, seen from the middle.
   * @hot
   */
  takeFrom(offset: Vector3): void {
    const meters = Math.max(offset.length(), LEAST_METERS);

    this._yaw = Math.atan2(offset.x, offset.z);
    this._pitch = Math.asin(Math.min(Math.max(offset.y / meters, -1), 1));
    this._meters = meters;
    this._wantedYaw = this._yaw;
    this._wantedPitch = this._pitch;
    this._wantedMeters = meters;
  }

  /** Where a hand wants it. */
  get wanted(): OrbitPose {
    return {
      yaw: this._wantedYaw,
      pitch: this._wantedPitch,
      meters: this._wantedMeters,
    };
  }

  /** Is there at once. */
  pose({ yaw, pitch, meters }: OrbitPose): void {
    this._yaw = yaw;
    this._pitch = pitch;
    this._meters = meters;
    this._wantedYaw = yaw;
    this._wantedPitch = pitch;
    this._wantedMeters = meters;
  }

  /** Goes round by a drag, as if it pulled the world along. */
  turn(rightPixels: number, downPixels: number): void {
    const pitch = this._wantedPitch + downPixels * RADIANS_A_PIXEL;

    this._wantedYaw -= rightPixels * RADIANS_A_PIXEL;
    this._wantedPitch = Math.min(
      Math.max(pitch, -MOST_PITCH_RADIANS),
      MOST_PITCH_RADIANS,
    );
  }

  /** @param times Of the distance there is: under 1 it comes nearer */
  zoom(times: number): void {
    this._wantedMeters = Math.min(
      Math.max(this._wantedMeters * times, LEAST_METERS),
      MOST_METERS,
    );
  }

  /**
   * Goes on to where it is wanted, by the visitor's clock.
   * @hot
   */
  advance(seconds: number): void {
    const share = 1 - Math.exp(-seconds / FOLLOWS_SECONDS);

    this._yaw += (this._wantedYaw - this._yaw) * share;
    this._pitch += (this._wantedPitch - this._pitch) * share;
    this._meters += (this._wantedMeters - this._meters) * share;
  }

  /** @hot */
  writeOffset(offset: Vector3): void {
    const level = Math.cos(this._pitch) * this._meters;

    offset.set(
      Math.sin(this._yaw) * level,
      Math.sin(this._pitch) * this._meters,
      Math.cos(this._yaw) * level,
    );
  }
}
