import { Box3, Ray, Vector3 } from "three";

/**
 * The jet's body without its wings, in metres: near enough to tell what stands
 * behind it, and nothing beside the thousands of triangles it stands for.
 */
const BODY = new Box3(new Vector3(-1.2, -0.85, -6), new Vector3(1.2, 0.5, 6.5));

const ray = new Ray();
const met = new Vector3();

/**
 * Whether the jet's body hides a point of its wings.
 * @hot
 */
export const isBehindBody = (eye: Vector3, point: Vector3): boolean => {
  if (BODY.containsPoint(point)) return false;

  ray.origin.copy(eye);
  ray.direction.copy(point).sub(eye).normalize();

  return (
    ray.intersectBox(BODY, met) !== null &&
    eye.distanceToSquared(met) < eye.distanceToSquared(point)
  );
};
