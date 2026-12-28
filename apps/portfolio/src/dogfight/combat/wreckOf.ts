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

/** Whether a jet that is lost was lost by flying into the ground. */
export const hasHitGround = (
  { position: { x, y, z } }: Pick<ShownJet, "position">,
  groundHeight: GroundHeight,
): boolean => y - groundHeight(x, z) < HITS_GROUND_UNDER_METERS;

/**
 * Where the fire is of a jet once it is lost: it falls on through the air, or burns
 * where it hit the ground.
 */
export const wreckOf = (
  jet: Pick<ShownJet, "position" | "velocity">,
  groundHeight: GroundHeight,
): Wreck => {
  const position = jet.position.clone();
  const velocity = jet.velocity.clone();

  if (hasHitGround(jet, groundHeight)) {
    position.y = groundHeight(position.x, position.z) + LIES_METERS;
    velocity.set(0, RISES_METERS_PER_SECOND, 0);
  }

  return { position, velocity };
};
