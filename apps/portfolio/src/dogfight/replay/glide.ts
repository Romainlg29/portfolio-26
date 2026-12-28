import { Quaternion, Vector3 } from "three";
import type { ShownJet } from "../combat/ShownFight";

/** Between two frames: how far from the first to the second, and how long that is. */
export type Moment = { share: number; seconds: number };

type Moving = { readonly position: Vector3; readonly velocity: Vector3 };

type Turning = {
  readonly attitude: Quaternion;
  /** As `ShownJet` has them */
  readonly rates: Vector3;
};

const from = new Vector3();
const turned = new Quaternion();
const whole = new Vector3();
const start = new Vector3();
const end = new Vector3();

/** How much of the way, of the first speed and of the last there is at a moment. */
const wayAt = (share: number): number => share * share * (3 - 2 * share);
const firstAt = (share: number): number => share * (1 - share) ** 2;
const lastAt = (share: number): number => share * share * (share - 1);

/**
 * Writes where something is between two moments. On a straight line from each to the
 * next it would jerk at every one of them; this goes on at the speed that it had.
 * @param out Not the place of either moment
 * @hot
 */
export const glidePlace = (
  out: Vector3,
  before: Moving,
  after: Moving,
  { share, seconds }: Moment,
): void => {
  from.subVectors(after.position, before.position);
  out
    .copy(before.position)
    .addScaledVector(from, wayAt(share))
    .addScaledVector(before.velocity, firstAt(share) * seconds)
    .addScaledVector(after.velocity, lastAt(share) * seconds);
};

/** The turn round the jet's own axes, for the rates it has. */
const writeTurn = (out: Vector3, { x, y, z }: Vector3): Vector3 =>
  out.set(x, -z, -y);

/** The axis of a small turn, as long as its angle. */
const writeAxis = (out: Vector3, turn: Quaternion): Vector3 => {
  // The same turn, the short way round
  const sign = turn.w < 0 ? -1 : 1;
  const sine = Math.hypot(turn.x, turn.y, turn.z);

  if (sine < 1e-9) return out.set(0, 0, 0);

  const angle = 2 * Math.atan2(sine, Math.abs(turn.w));

  return out.set(turn.x, turn.y, turn.z).multiplyScalar((sign * angle) / sine);
};

/**
 * Writes how something is turned between two moments, without a jerk at either.
 * @param out Not the attitude of either moment
 * @hot
 */
const glideAttitude = (
  out: Quaternion,
  before: Turning,
  after: Turning,
  { share, seconds }: Moment,
): void => {
  turned.copy(before.attitude).invert().multiply(after.attitude);
  writeAxis(whole, turned)
    .multiplyScalar(wayAt(share))
    .addScaledVector(writeTurn(start, before.rates), firstAt(share) * seconds)
    .addScaledVector(writeTurn(end, after.rates), lastAt(share) * seconds);

  const angle = whole.length();

  if (angle > 1e-9) {
    turned.setFromAxisAngle(whole.divideScalar(angle), angle);
  } else turned.identity();
  out.copy(before.attitude).multiply(turned);
};

/**
 * Shows a jet between two frames as it flew there. On straight lines it jerked at
 * each of the fifteen a second, which looks like a picture that cannot keep up.
 * @hot
 */
export const glideJet = (
  jet: ShownJet,
  before: Readonly<ShownJet>,
  after: Readonly<ShownJet>,
  moment: Moment,
): void => {
  const { share } = moment;

  jet.between(before, after, share);
  glidePlace(jet.position, before, after, moment);
  glideAttitude(jet.attitude, before, after, moment);
  jet.throttle += (after.throttle - jet.throttle) * share;
  jet.loadFactor += (after.loadFactor - jet.loadFactor) * share;
};
