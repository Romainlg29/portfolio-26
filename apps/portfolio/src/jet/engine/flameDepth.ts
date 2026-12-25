import {
  cameraFar,
  cameraNear,
  cameraPosition,
  cameraProjectionMatrixInverse,
  cameraWorldMatrix,
  positionGeometry,
  varying,
  vec2,
  vec4,
  viewZToPerspectiveDepth,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { FLAME } from "@/hangar";

/** A flame, within its petals at the exit, and how it widens behind them. */
const RADIUS_METERS = 0.33;
const WIDENS = 0.036;
/** Less than this before the exit is still behind it. */
const EXIT_SPARE_METERS = 0.03;

/** Where a ray meets a flame: how far off, by how much, and whether it does. */
type Meeting = {
  meters: Node<"float">;
  /** Of the flame's radius squared, what the ray leaves on its near side */
  inside: Node<"float">;
  isMet: Node<"bool">;
};

/** Through each pixel of a quad over the window, a metre deep, in the scene. */
const rayThroughWindow = (): Node<"vec3"> => {
  const ahead = cameraProjectionMatrixInverse.mul(
    vec4(positionGeometry.xy, 0.5, 1),
  );

  return varying(
    cameraWorldMatrix.mul(vec4(ahead.xyz.div(ahead.z.negate()), 0)).xyz,
  );
};

const meetFlame = (ray: Node<"vec3">, asideMeters: number): Meeting => {
  const from = cameraPosition.xy.sub(vec2(asideMeters, FLAME.heightMeters));
  const slant = ray.xy.dot(ray.xy).max(1e-6).toVar();
  const nearest = ray.xy.dot(from).negate().div(slant).toVar();
  const behindExit = cameraPosition.z
    .add(ray.z.mul(nearest))
    .sub(FLAME.exitMeters);
  const radius = behindExit.clamp(0, 9).mul(WIDENS).add(RADIUS_METERS);
  const miss = from.add(ray.xy.mul(nearest));
  const inside = radius.mul(radius).sub(miss.dot(miss)).toVar();
  const entry = nearest.sub(inside.max(0).div(slant).sqrt()).max(0.1);
  // From ahead of the jet the gas is met no sooner than it is let out
  const atExit = cameraPosition.z.sub(FLAME.exitMeters).negate().div(ray.z);
  const meters = ray.z
    .greaterThan(1e-4)
    .select(entry.max(atExit), entry)
    .toVar();
  const place = cameraPosition.z.add(ray.z.mul(meters));

  return {
    meters,
    inside,
    isMet: inside
      .greaterThan(0)
      .and(place.greaterThan(FLAME.exitMeters - EXIT_SPARE_METERS)),
  };
};

/**
 * How deep in the window the flames begin at each pixel, as the depth buffer
 * has it. Tested against the scene, at its full size and with its samples, the
 * petals cut a flame that was marched at half of it without a stair.
 */
export const flameDepth = (): Node<"float"> => {
  const ray = rayThroughWindow().toVar();
  const left = meetFlame(ray, -FLAME.asideMeters);
  const right = meetFlame(ray, FLAME.asideMeters);
  const isLeft = left.isMet
    .and(right.isMet.not().or(left.meters.lessThan(right.meters)))
    .or(
      left.isMet
        .not()
        .and(right.isMet.not())
        .and(left.inside.greaterThan(right.inside)),
    );
  const meters = isLeft.select(left.meters, right.meters);

  return viewZToPerspectiveDepth(meters.negate(), cameraNear, cameraFar);
};
