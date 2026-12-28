import type { Vector3Tuple } from "three";
import {
  cameraPosition,
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  positionGeometry,
  positionWorld,
  screenUV,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { isHeadset } from "@/quality/isHeadset";
import { pictureEye } from "./PictureEye";

/** Where a point of the scene is in the pictures that were drawn. */
const placeOfPoint = (point: Node<"vec3">): Node<"vec2"> => {
  const seen = pictureEye.through.mul(vec4(point, 1));

  return seen.xy.div(seen.w.max(0.01)).mul(vec2(0.5, -0.5)).add(0.5);
};

/** The window's own place on the page, and the point's in the headset. */
const eitherPlace = (point: () => Node<"vec3">): Node<"vec2"> =>
  isHeadset()
    ? pictureEye.isWorn.greaterThan(0.5).select(placeOfPoint(point()), screenUV)
    : screenUV;

/**
 * Where to read a picture of what a surface mirrors.
 * @param meters How far behind the surface that is seen, about
 */
export const placeBehindSurface = (meters: number): Node<"vec2"> =>
  eitherPlace(() => {
    const ray = positionWorld.sub(cameraPosition);

    return positionWorld.add(ray.normalize().mul(meters));
  });

/** Through each pixel of a quad over the window, a metre deep, in the scene. */
export const rayThroughWindow = (): Node<"vec3"> => {
  const ahead = cameraProjectionMatrixInverse.mul(
    vec4(positionGeometry.xy, 0.5, 1),
  );

  return varying(
    cameraWorldMatrix.mul(vec4(ahead.xyz.div(ahead.z.negate()), 0)).xyz,
  );
};

/**
 * Where to read a picture that is laid over the window.
 * @param around What it shows is about there: a ray is as deep as it is nearest
 */
export const placeOverWindow = (around: Readonly<Vector3Tuple>): Node<"vec2"> =>
  eitherPlace(() => {
    const ray = rayThroughWindow();
    const depth = vec3(...around)
      .sub(cameraPosition)
      .dot(ray)
      .div(ray.dot(ray))
      .max(1);

    return cameraPosition.add(ray.mul(depth));
  });
