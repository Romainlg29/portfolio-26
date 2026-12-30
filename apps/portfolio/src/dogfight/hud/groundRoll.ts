import { MathUtils, type Vector3 } from "three";
import type { Combat } from "../combat/Combat";

/**
 * Over the ground, metres a second: a jet on its wheels goes by the ground up to
 * the first, and by the air from the second on, as every jet that flies.
 */
const BY_GROUND_UNTIL = 20;
const BY_AIR_FROM = 40;

/** What tells how a jet goes, on its wheels or off them. */
export type GoingJet = {
  own: Pick<Combat["own"], "velocity">;
  shown: { own: Pick<Combat["shown"]["own"], "wind"> };
  approach: Pick<Combat["approach"], "isOnGround">;
};

/**
 * How much of what the jet tells is of the air, from 0 to 1.
 * @hot
 */
const airShareOf = ({ own, approach }: GoingJet): number =>
  approach.isOnGround
    ? MathUtils.smoothstep(own.velocity.length(), BY_GROUND_UNTIL, BY_AIR_FROM)
    : 1;

/**
 * The speed to tell a pilot, metres a second. A jet that stands in the wind
 * stands still, whatever the air about it does.
 * @hot
 */
export const toldSpeedOf = (jet: GoingJet): number => {
  const { velocity } = jet.own;

  return MathUtils.lerp(
    velocity.length(),
    velocity.distanceTo(jet.shown.own.wind),
    airShareOf(jet),
  );
};

/**
 * Where the jet goes. One that stands goes nowhere, and what is left of its
 * speed points anywhere: its nose is where it would go.
 * @hot
 */
export const findCourse = (
  jet: GoingJet,
  nose: Vector3,
  course: Vector3,
): Vector3 =>
  course
    .copy(jet.own.velocity)
    .addScaledVector(nose, (1 - airShareOf(jet)) * BY_GROUND_UNTIL);
