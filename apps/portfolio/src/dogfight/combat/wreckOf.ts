import type { Vector3 } from "three";
import type { ShownJet } from "./ShownFight";

/** Metres over the sea, at x and z. */
export type GroundHeight = (x: number, z: number) => number;

export type Wreck = { position: Vector3; velocity: Vector3 };

/** Lost lower than this, a jet has hit the ground: the last look is a little off. */
const HITS_GROUND_UNDER_METERS = 30;
/** Its fire is not half in the hill, and rises. */
const LIES_METERS = 9;
const RISES_METERS_PER_SECOND = 24;

/**
 * What is left of a jet once it is lost: it falls on through the air, or burns
 * where it hit the ground.
 */
export const wreckOf = (
  jet: Pick<ShownJet, "position" | "velocity">,
  groundHeight: GroundHeight,
): Wreck => {
  const position = jet.position.clone();
  const velocity = jet.velocity.clone();
  const groundMeters = groundHeight(position.x, position.z);

  if (position.y - groundMeters < HITS_GROUND_UNDER_METERS) {
    position.y = groundMeters + LIES_METERS;
    velocity.set(0, RISES_METERS_PER_SECOND, 0);
  }

  return { position, velocity };
};
