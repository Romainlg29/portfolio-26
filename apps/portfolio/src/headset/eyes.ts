import { type Camera, MathUtils, type PerspectiveCamera } from "three";

/** Tells three 0.187 which way a camera keeps its depth: only it writes that. */
export const markReversed = (camera: Camera): void => {
  (camera as unknown as { _reversedDepth: boolean })._reversedDepth = true;
};

/**
 * Has a camera keep its depth the other way round, as the renderer does: a
 * headset gives the usual way, by which nothing 10 km away is told apart.
 * @hot
 */
export const reverseDepth = (
  camera: PerspectiveCamera,
  near: number,
  far: number,
): void => {
  const { elements } = camera.projectionMatrix;

  elements[10] = near / (far - near);
  elements[14] = (far * near) / (far - near);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  markReversed(camera);
};

/** How far a projection sees to each side, as tangents. */
type Sides = { across: number; up: number };

const sides: Sides = { across: 0, up: 0 };

/** @hot */
const widen = ({ projectionMatrix }: PerspectiveCamera): void => {
  const { elements } = projectionMatrix;

  sides.across = Math.max(
    sides.across,
    (1 + Math.abs(elements[8]!)) / elements[0]!,
  );
  sides.up = Math.max(sides.up, (1 + Math.abs(elements[9]!)) / elements[5]!);
};

/**
 * Has one camera see all that either eye does, to choose the land by.
 * @hot
 */
export const seeAll = (
  camera: PerspectiveCamera,
  eyes: readonly PerspectiveCamera[],
): void => {
  sides.across = 0;
  sides.up = 0;
  for (const eye of eyes) widen(eye);

  camera.fov = MathUtils.radToDeg(Math.atan(sides.up)) * 2;
  camera.aspect = sides.across / sides.up;
  camera.updateProjectionMatrix();
};
