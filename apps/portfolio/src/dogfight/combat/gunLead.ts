import type { Vector3 } from "three";

/** As the server's gun: `crates/combat/src/gun.rs`. */
const MUZZLE_METERS_PER_SECOND = 1050;
const GRAVITY = 9.80665;
/** Each pass takes the time of flight from the lead before it. */
const PASSES = 3;

/** Of another jet, as seen from the visitor's own. */
export type Mark = {
  /** The way to it, metres long */
  readonly towards: Readonly<Vector3>;
  /** Of its velocity, what the visitor's jet does not share */
  readonly drift: Readonly<Vector3>;
  /** How its velocity changes: a jet that turns is not where it was headed */
  readonly acceleration: Readonly<Vector3>;
};

/**
 * Where the nose has to point for a round fired now to meet the jet: the way to
 * it, led by where it goes and turns, and by what the round drops.
 * @returns `lead`, metres long
 * @hot
 */
export const gunLead = (
  lead: Vector3,
  { towards, drift, acceleration }: Mark,
): Vector3 => {
  lead.copy(towards);
  for (let pass = 0; pass < PASSES; pass += 1) {
    const seconds = lead.length() / MUZZLE_METERS_PER_SECOND;
    const half = (seconds * seconds) / 2;

    lead
      .copy(towards)
      .addScaledVector(drift, seconds)
      .addScaledVector(acceleration, half);
    lead.y += GRAVITY * half;
  }

  return lead;
};
