import { Quaternion, type Vector3 } from "three";

/** How far a held hand turns for all of the stick: a wrist goes no farther. */
const LEAN_RADIANS = { roll: 0.65, pitch: 0.5 } as const;
/** How far an arm moves for all of it, when the wrist stays as it is. */
const MOVE_METERS = 0.14;
/** From idle to all that the lever has, for an arm that pushes it. */
export const PUSH_METERS = 0.22;

export type Lean = { pitch: number; roll: number };

/** Where a hand is and how it is turned, in the seat: the nose is to -z. */
export type Held = { place: Vector3; attitude: Quaternion };

const turn = new Quaternion();

/**
 * How far a hand leans the stick it holds, as shares of all it has: back is a
 * pitch up, and to the right a roll to the right. More than 1 is too far. A
 * wrist that turns and an arm that moves both count, as they do on a real one.
 * @param now The hand as it is
 * @param taken As it took hold, its attitude the other way round
 * @hot
 */
export const leanOf = (now: Held, taken: Held, into: Lean): Lean => {
  turn.copy(now.attitude).multiply(taken.attitude);
  // Small angles: twice the vector part, the shorter way round
  const double = turn.w < 0 ? -2 : 2;

  into.pitch =
    (turn.x * double) / LEAN_RADIANS.pitch +
    (now.place.z - taken.place.z) / MOVE_METERS;
  into.roll =
    (-turn.z * double) / LEAN_RADIANS.roll +
    (now.place.x - taken.place.x) / MOVE_METERS;

  return into;
};
