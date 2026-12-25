import { atan, dot, float, length, sin, smoothstep, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";
import { emberColor } from "./emberColor";
import { fireStrength, TUNNEL } from "./tunnelFire";

/** The square plate round the mouth, its posts and its bolts. */
const FRONT_METERS = 11.55;
const BACK_METERS = 12.75;
const HALF_WIDTH_METERS = 3.1;
/** Under it is the floor, which has its own light. */
const FOOT_METERS = -2.38;
/** The crown of the lip, the nearest thing to it that shines. */
const EDGE_RADIUS_METERS = 2.12;
const EDGE_METERS = 11.98;
/** The lip is thick: nearer than this it is no line. */
const EDGE_SPREAD_SQUARED = 0.03;
const EDGE_ENERGY = 1;
/** Of the flames' light on it, what soot and their own slant leave. */
const DIRECT_LEFT = 0.15;
/** How far the soot is fanned out from the lip, and how much it takes. */
const SOOT_METERS = 1.15;
const SOOT_DEEPEST = 0.92;

const offsetFrom = (place: Node<"vec3">): Node<"vec2"> =>
  place.xy.sub(vec3(0, TUNNEL.heightMeters, 0).xy);

const isFrame = (place: Node<"vec3">): Node<"bool"> =>
  place.z
    .greaterThan(FRONT_METERS)
    .and(place.z.lessThan(BACK_METERS))
    .and(place.x.abs().lessThan(HALF_WIDTH_METERS))
    .and(place.y.greaterThan(FOOT_METERS));

/** Fanned round the mouth by the gas that spills, and more of it upwards. */
const sootAt = (place: Node<"vec3">): Node<"float"> => {
  const offset = offsetFrom(place);
  const angle = atan(offset.y, offset.x);
  const beyond = length(offset).sub(EDGE_RADIUS_METERS);
  const tongues = sin(angle.mul(11).add(sin(angle.mul(4)).mul(2.1)))
    .mul(0.28)
    .add(sin(angle.mul(29).add(1.3)).mul(0.12))
    .add(0.75)
    .add(smoothstep(0.2, 2, offset.y).mul(0.35));

  return smoothstep(tongues.mul(SOOT_METERS), 0, beyond).mul(SOOT_DEEPEST);
};

/** What is left of the flames' own light on the frame; all of it elsewhere. */
const sootOnFrame = (place: Node<"vec3">): Node<"float"> =>
  isFrame(place).select(sootAt(place).oneMinus().mul(DIRECT_LEFT), 1);

/**
 * What the lip's glow gives the frame round it: from so near and so flat that
 * it is gone within a metre, and catches each bolt on the side to the mouth.
 */
const frameGlow = (place: Node<"vec3">, facing: Node<"vec3">): Node<"vec3"> => {
  const offset = offsetFrom(place);
  const radius = length(offset).max(0.1);
  const edge = offset.div(radius).mul(EDGE_RADIUS_METERS);
  const to = vec3(edge.sub(offset), float(EDGE_METERS).sub(place.z));
  const squared = dot(to, to).add(EDGE_SPREAD_SQUARED);
  const energy = dot(to, facing)
    .max(0)
    .div(squared)
    .mul(sootAt(place).mul(0.6).oneMinus())
    .mul(fireStrength)
    .mul(EDGE_ENERGY);

  return isFrame(place).select(emberColor(energy.min(6)), vec3(0));
};

/** The flames' light on the tunnel's frame, with what its lip adds to it. */
export const litFrame = (
  light: Node<"vec3">,
  place: Node<"vec3">,
  facing: Node<"vec3">,
): Node<"vec3"> => light.mul(sootOnFrame(place)).add(frameGlow(place, facing));
