import { type PerspectiveCamera, Vector3 } from "three";
import type { GroundHeight } from "../../combat/wreckOf";
import type { Staged } from "../ReplayCamera";

/** Straight up, for a camera that stands level. */
export const UP = new Vector3(0, 1, 0);

/** One way to film a flight. Its places are of the world, whose middle is `own`. */
export type Rig = {
  /** Begins anew, on what it is given next */
  cut: () => void;
  /**
   * @param seconds What went by in the flight
   * @param handSeconds And for the visitor
   */
  place: (
    camera: PerspectiveCamera,
    staged: Staged,
    seconds: number,
    handSeconds: number,
  ) => void;
};

/**
 * Has it see so much of the picture's height.
 * @hot
 */
export const openTo = (camera: PerspectiveCamera, degrees: number): void => {
  if (camera.fov === degrees) return;

  camera.fov = degrees;
  camera.updateProjectionMatrix();
};

/**
 * Keeps a place over the ground and the sea.
 * @hot
 */
export const keepOver = (
  place: Vector3,
  groundHeight: GroundHeight,
  meters: number,
): void => {
  place.y = Math.max(place.y, groundHeight(place.x, place.z) + meters);
};
