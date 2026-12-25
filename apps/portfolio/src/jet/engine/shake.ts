import type { PerspectiveCamera } from "three";

/** At full reheat, how far the picture trembles. */
const TREMOR_RADIANS = 0.00055;
/** From this share of reheat on. */
const FELT_FROM = 0.35;

/**
 * Shakes a camera that is placed anew at every frame, after all that keeps
 * still has been drawn with it.
 * @hot
 */
export const shake = (
  camera: PerspectiveCamera,
  reheatShare: number,
  seconds: number,
): void => {
  const strength =
    TREMOR_RADIANS * Math.max(0, (reheatShare - FELT_FROM) / (1 - FELT_FROM));

  if (strength === 0) return;

  camera.rotateX(
    strength * (Math.sin(seconds * 83) * 0.6 + Math.sin(seconds * 47.3) * 0.4),
  );
  camera.rotateY(
    strength *
      0.7 *
      (Math.sin(seconds * 71.7) * 0.5 + Math.sin(seconds * 39.1) * 0.5),
  );
  camera.updateMatrixWorld();
};
