import { Quaternion } from "three";

/** How far a held hand leans for all of the stick: a wrist goes no farther. */
const LEAN_RADIANS = { roll: 0.6, pitch: 0.45 } as const;
/** From idle to full reheat, for an arm that pushes the lever. */
export const PUSH_METERS = 0.22;

export type Lean = { pitch: number; roll: number };

const turn = new Quaternion();

/**
 * How far a hand leans the stick it holds, as shares of all it has: back is a
 * pitch up, and to the right a roll to the right. More than 1 is too far.
 * @param attitude Of the hand now
 * @param takenInverse The other way round, as it took hold
 * @hot
 */
export const leanOf = (
  attitude: Quaternion,
  takenInverse: Quaternion,
  into: Lean,
): Lean => {
  turn.copy(attitude).multiply(takenInverse);
  // Small angles: twice the vector part, the shorter way round
  const double = turn.w < 0 ? -2 : 2;

  into.pitch = (turn.x * double) / LEAN_RADIANS.pitch;
  into.roll = (-turn.z * double) / LEAN_RADIANS.roll;

  return into;
};
