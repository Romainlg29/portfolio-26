import { dot, exp2, float, smoothstep, vec2, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";
import { workLampsLeft } from "./tunnelFire";

/**
 * The two small lamps on arms before the exhaust tunnel's frame, where
 * `tools/hangar` has them. Their baked light is lost in the hangar's own, as
 * that follows the station's mood: here it is worked out once more, stronger.
 */
const LAMP = { asideMeters: 2.15, heightMeters: 3.24, meters: 11.68 } as const;
/** They lean aft, to the plate. */
const TO_LAMP = vec3(0, 0.79, -0.61);
const COLOR = vec3(1, 0.7, 0.4);
/** Bent off near them, for the plate's corners not to burn out. */
const SPREAD_SQUARED = 0.8;
const STRENGTH = 2.4;
/** Nothing past the plate sees them. */
const PLATE_METERS = 12.5;
/** Two soft pools on the floor, ahead of the plate, by how far apart they lie. */
const POOL = {
  meters: 10.75,
  asideMeters: 1.9,
  wideMeters: 1.5,
  longMeters: 1.15,
  strength: 0.8,
} as const;

/** What both give a point: near, and from above, so each bolt has a shadow. */
export const workLight = (
  place: Node<"vec3">,
  facing: Node<"vec3">,
): Node<"vec3"> => {
  // The nearer of the two is most of it
  const to = vec3(
    float(LAMP.asideMeters).mul(place.x.sign()).sub(place.x),
    float(LAMP.heightMeters).sub(place.y),
    float(LAMP.meters).sub(place.z),
  ).toVar();
  const squared = dot(to, to).toVar();
  const lobe = dot(to, TO_LAMP).max(0);
  const met = dot(to, facing).max(0);

  return COLOR.mul(
    lobe
      .mul(met)
      .div(squared)
      .div(squared.add(SPREAD_SQUARED))
      .mul(place.z.lessThan(PLATE_METERS).select(STRENGTH, 0))
      .mul(workLampsLeft),
  );
};

/** What of it comes to the floor, in two pools before the plate. */
export const workLightOnFloor = (place: Node<"vec3">): Node<"vec3"> => {
  const away = vec2(
    place.x.abs().sub(POOL.asideMeters).div(POOL.wideMeters),
    place.z.sub(POOL.meters).div(POOL.longMeters),
  );

  return COLOR.mul(
    exp2(dot(away, away).negate())
      .mul(smoothstep(PLATE_METERS, LAMP.meters, place.z))
      .mul(POOL.strength)
      .mul(workLampsLeft),
  );
};
