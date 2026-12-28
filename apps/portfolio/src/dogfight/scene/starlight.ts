import { floor, fract, hash, length, smoothstep, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";
import { stars } from "./air";

/** Cells across the sky, each of which may hold a star. */
const CELLS = 70;
const RADIUS = 0.06;
/** Few are bright, as it is. */
const RARITY = 6;
const LIGHT = vec3(0.8, 0.9, 1.1);
const BRIGHTEST = 5;

/** The stars in a direction, which the haze takes near the horizon. */
export const starlight = (direction: Node<"vec3">): Node<"vec3"> => {
  const place = direction.mul(CELLS);
  const cell = floor(place);
  const seed = cell.x.add(cell.y.mul(311)).add(cell.z.mul(97_003)).add(5e6);
  const aside = vec3(hash(seed.add(1)), hash(seed.add(2)), hash(seed.add(3)))
    .mul(0.6)
    .add(0.2);
  const spot = smoothstep(RADIUS * 3, 0, length(fract(place).sub(aside)));

  return LIGHT.mul(spot.mul(spot))
    .mul(hash(seed).pow(RARITY))
    .mul(BRIGHTEST)
    .mul(smoothstep(0.02, 0.35, direction.y))
    .mul(stars);
};
