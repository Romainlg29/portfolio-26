import { Quaternion, Vector3 } from "three";
import type { Motion } from "../net/messages";
import { Correction } from "./Correction";
import { STEP_SECONDS } from "./OwnJet";

/** Further ahead than this a jet may have done anything. */
const FARTHEST_SECONDS = 0.6;
/** More than any missile pulls, in metres a second, each second. */
const MOST_ACCELERATION = 500;

const NO_TURN = [0, 0, 0, 1] as const;

const velocityNow = new Vector3();
const seenAttitude = new Quaternion();
const turnBetween = new Quaternion();
const axis = new Vector3();
const positionBefore = new Vector3();
const attitudeBefore = new Quaternion();
const positionNow = new Vector3();
const attitudeNow = new Quaternion();

const GRAVITY = 9.80665;

/** Seconds since the last sighting, and since the one before it. */
export type Ahead = { seconds: number; beforeSeconds: number };

type Sighting = Pick<Motion, "position" | "velocity"> &
  Partial<Pick<Motion, "attitude">>;

/**
 * Something that others fly: a jet or a missile. It is shown where it will be
 * by the time the server takes in what the pilot does now, so that whoever
 * aims at what they see hits it. Without that they would aim at the past.
 */
export class Follower {
  /** Where it is shown */
  readonly position = new Vector3();
  readonly attitude = new Quaternion();
  readonly velocity = new Vector3();

  protected readonly _correction = new Correction();
  protected readonly _seenPosition = new Vector3();
  protected readonly _seenVelocity = new Vector3();
  protected readonly _seenAttitude = new Quaternion();
  protected readonly _acceleration = new Vector3();
  /** Axis and radians a second, in the world */
  protected readonly _spin = new Vector3();
  protected _seenAtStep = -1;

  /** How its velocity is seen to change, metres a second, each second. */
  get acceleration(): Readonly<Vector3> {
    return this._acceleration;
  }

  /** How hard it is seen to turn, in g: what its wings hold of it. */
  get loadFactor(): number {
    const { x, y, z } = this._acceleration;

    return Math.hypot(x, y + GRAVITY, z) / GRAVITY;
  }

  /** Whether it was seen, and not lost since. */
  get isKnown(): boolean {
    return this._seenAtStep >= 0;
  }

  /** Forgets it, until it is seen again. */
  lose(): void {
    this._seenAtStep = -1;
  }

  /**
   * Takes in where it was seen.
   * @param step The fight's, when it was there
   * @param ahead How far ahead of that it is shown now
   */
  see(sighting: Sighting, step: number, ahead: Ahead): void {
    const isNew = this._seenAtStep < 0;
    const seconds = (step - this._seenAtStep) * STEP_SECONDS;

    if (seconds <= 0) return;

    this._carryOn(positionBefore, attitudeBefore, ahead.beforeSeconds);
    this._correction.apply(positionBefore, attitudeBefore);
    velocityNow.fromArray(sighting.velocity);
    seenAttitude.fromArray(sighting.attitude ?? NO_TURN);

    if (isNew) {
      this._acceleration.set(0, 0, 0);
      this._spin.set(0, 0, 0);
    } else {
      this._acceleration
        .subVectors(velocityNow, this._seenVelocity)
        .divideScalar(seconds)
        .clampLength(0, MOST_ACCELERATION);
      this._readSpin(seconds);
    }

    this._seenPosition.fromArray(sighting.position);
    this._seenVelocity.copy(velocityNow);
    this._seenAttitude.copy(seenAttitude);
    this._seenAtStep = step;

    if (isNew) {
      this._correction.reset();
    } else {
      this._carryOn(positionNow, attitudeNow, ahead.seconds);
      this._correction.take(
        positionBefore,
        attitudeBefore,
        positionNow,
        attitudeNow,
      );
    }
  }

  /**
   * Works out where to show it.
   * @param aheadSeconds Since it was last seen
   * @hot
   */
  show(aheadSeconds: number, seconds: number): void {
    this._correction.fade(seconds);
    this._carryOn(this.position, this.attitude, aheadSeconds);
    this._correction.apply(this.position, this.attitude);
    this.velocity
      .copy(this._seenVelocity)
      .addScaledVector(
        this._acceleration,
        Math.min(aheadSeconds, FARTHEST_SECONDS),
      );
  }

  /** @hot */
  protected _carryOn(
    position: Vector3,
    attitude: Quaternion,
    aheadSeconds: number,
  ): void {
    const seconds = Math.min(aheadSeconds, FARTHEST_SECONDS);
    const radiansPerSecond = this._spin.length();

    position
      .copy(this._seenPosition)
      .addScaledVector(this._seenVelocity, seconds)
      .addScaledVector(this._acceleration, (seconds * seconds) / 2);
    attitude.copy(this._seenAttitude);
    if (radiansPerSecond < 1e-4) return;

    axis.copy(this._spin).divideScalar(radiansPerSecond);
    attitude.premultiply(
      turnBetween.setFromAxisAngle(axis, radiansPerSecond * seconds),
    );
  }

  protected _readSpin(seconds: number): void {
    turnBetween
      .copy(this._seenAttitude)
      .invert()
      .premultiply(seenAttitude)
      .normalize();
    // The short way round
    if (turnBetween.w < 0) {
      turnBetween.set(
        -turnBetween.x,
        -turnBetween.y,
        -turnBetween.z,
        -turnBetween.w,
      );
    }

    const radians = 2 * Math.acos(Math.min(turnBetween.w, 1));

    this._spin
      .set(turnBetween.x, turnBetween.y, turnBetween.z)
      .normalize()
      .multiplyScalar(radians / seconds);
  }
}
