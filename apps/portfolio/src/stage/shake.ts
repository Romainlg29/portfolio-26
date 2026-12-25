import type { PerspectiveCamera } from "three";
import { rumble } from "./tremorCurves";

/** At full strength, how far the head goes: small, for what is read to be. */
const METERS = 0.0045;
const TURN_RADIANS = 0.0013;
const ROLL_RADIANS = 0.0042;

/**
 * Shakes a camera that is placed anew at every frame, after all that keeps
 * still has been drawn with it.
 * @param strength 1 for the hardest an engine does
 * @hot
 */
export const shake = (
  camera: PerspectiveCamera,
  strength: number,
  seconds: number,
): void => {
  if (strength <= 0) return;

  camera.translateX(rumble(seconds, 0) * METERS * strength);
  camera.translateY(rumble(seconds, 1) * METERS * strength);
  camera.rotateX(rumble(seconds, 2) * TURN_RADIANS * strength);
  camera.rotateY(rumble(seconds, 3) * TURN_RADIANS * strength);
  camera.rotateZ(rumble(seconds, 4) * ROLL_RADIANS * strength);
  camera.updateMatrixWorld();
};
