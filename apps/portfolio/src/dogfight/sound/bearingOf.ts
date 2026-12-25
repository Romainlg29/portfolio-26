import { Quaternion, Vector3 } from "three";
import type { Combat } from "../combat/Combat";

/** A sound from the side is still heard by the other ear. */
const MOST = 0.85;

const direction = new Vector3();
const inverse = new Quaternion();

/**
 * On which side of the pilot's head something of the world is, from -1, on the
 * left, to 1.
 * @hot
 */
export const bearingOf = (
  towards: Vector3,
  { own, head }: Pick<Combat, "own" | "head">,
): number => {
  if (towards.lengthSq() === 0) return 0;

  direction.copy(towards).normalize();
  direction.applyQuaternion(inverse.copy(own.attitude).invert());
  direction.applyQuaternion(inverse.copy(head.attitude).invert());

  return direction.x * MOST;
};
