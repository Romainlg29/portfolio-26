import type { Vector3 } from "three";

/** By chance, from -1 to 1. */
export const eitherWay = (): number => Math.random() * 2 - 1;

/** Moves a point, or a speed, by up to so much each way. */
export const scatter = (vector: Vector3, most: number): Vector3 => {
  vector.x += eitherWay() * most;
  vector.y += eitherWay() * most;
  vector.z += eitherWay() * most;

  return vector;
};
