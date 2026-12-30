import { abs, float, mx_noise_float, smoothstep, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

type Value = Node<"float">;

/**
 * How much of a pixel a stripe covers, at any distance.
 * @param off From its middle
 */
export const stripe = (off: Value, half: number, pixel: Value): Value =>
  float(half)
    .sub(abs(off))
    .div(pixel)
    .add(0.5)
    .clamp(0, 1)
    .mul(
      float(half * 2)
        .div(pixel)
        .min(1),
    );

/** The same place in each of many stretches that follow each other, from their middle. */
export const repeated = (value: Value, every: number): Value =>
  value.div(every).fract().sub(0.5).mul(every);

/**
 * How rough a surface is at a place, about 0, by bumps of a size. They go before
 * they are smaller than a pixel, or they would glitter.
 */
export const grain = (
  place: Node<"vec2">,
  meters: number,
  pixel: Value,
): Value =>
  mx_noise_float(vec3(place.div(meters), meters)).mul(
    smoothstep(meters * 0.7, meters * 0.2, pixel),
  );

/**
 * Asphalt from close by, about 1: stones, where it was rolled, and the seams of tar
 * between the lanes that it was laid in.
 */
export const asphaltAt = (place: Node<"vec2">, pixel: Value): Value => {
  const stones = grain(place, 0.035, pixel)
    .mul(0.5)
    .add(grain(place, 0.16, pixel).mul(0.28))
    .add(grain(place, 0.9, pixel).mul(0.16));
  const seams = stripe(repeated(place.y.add(3.75), 7.5), 0.05, pixel)
    .add(stripe(repeated(place.x, 73), 0.06, pixel))
    .clamp(0, 1);

  return stones.add(1).mul(seams.mul(-0.45).add(1));
};

/** The slabs that a parking is laid of, about 1. */
export const slabsAt = (place: Node<"vec2">, pixel: Value): Value => {
  const joints = stripe(repeated(place.x, 7.5), 0.05, pixel)
    .add(stripe(repeated(place.y, 7.5), 0.05, pixel))
    .clamp(0, 1);
  const slab = place.div(7.5).floor();
  const shade = slab.x.mul(12.99).add(slab.y.mul(78.23)).sin().mul(437.5);

  return grain(place, 0.06, pixel)
    .mul(0.2)
    .add(grain(place, 1.4, pixel).mul(0.12))
    .add(shade.fract().mul(0.14))
    .add(0.93)
    .mul(joints.mul(-0.5).add(1));
};
