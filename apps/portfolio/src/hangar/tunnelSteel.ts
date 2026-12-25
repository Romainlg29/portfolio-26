import { abs, float, mix, sin, smoothstep, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";
import type { TunnelPlace } from "./TunnelMaterial";
import { TUNNEL } from "./tunnelFire";

/** The lip's sections, whose joints are under straps that the model has. */
const SECTIONS = 16;
const SECTION_RADIANS = (Math.PI * 2) / SECTIONS;
const STRAP_HALF_METERS = 0.05;
/** How far from a strap the soot lies that it keeps the gas from. */
const LEE_METERS = 0.12;
/** The colours that heat leaves on steel, from the throat out to the crown. */
const SCALED = vec3(0.045, 0.042, 0.042);
const BLUED = vec3(0.028, 0.036, 0.066);
const PURPLED = vec3(0.066, 0.036, 0.05);
const STRAW = vec3(0.12, 0.082, 0.036);
const BARE = vec3(0.088, 0.086, 0.084);
const SOOT_LEFT = 0.3;
/** The straps are newer, and less scorched. */
const STRAP = vec3(0.035, 0.034, 0.033);

/** Of the lip's heat, what gets through to its straps. */
const STRAP_HEAT = 0.3;

/** The liner's sheets: the straps along it, two bolts at a time on each. */
const SPLICES = 10;
const SPLICE_RADIANS = (Math.PI * 2) / SPLICES;
const SPLICE_HALF_METERS = 0.055;
const BOLT_PITCH_METERS = 0.14;

/** How far round a point is from the nearest of some joints, in metres. */
const toJoint = (
  { angle, radius }: TunnelPlace,
  apartRadians: number,
): Node<"float"> =>
  angle.div(apartRadians).fract().sub(0.5).mul(apartRadians).mul(radius);

/** How far round the liner an angle is from the nearest strap, in metres. */
export const toSplice = (angle: Node<"float">): Node<"float"> =>
  angle
    .div(SPLICE_RADIANS)
    .fract()
    .sub(0.5)
    .mul(SPLICE_RADIANS * TUNNEL.radiusMeters);

/** Where the lip's own straps are. */
const strapAt = (place: TunnelPlace): Node<"float"> =>
  smoothstep(
    STRAP_HALF_METERS,
    STRAP_HALF_METERS - 0.005,
    abs(toJoint(place, SECTION_RADIANS)),
  );

/** Soot in tongues along the gas, each as wide and as long as it likes. */
const tongues = ({ angle, radius }: TunnelPlace): Node<"float"> =>
  sin(angle.mul(47).add(sin(angle.mul(11)).mul(2.7)))
    .mul(0.5)
    .add(sin(angle.mul(89).add(radius.mul(7))).mul(0.3))
    .add(sin(angle.mul(19).add(1.1)).mul(0.4))
    .add(sin(angle.mul(233).add(sin(angle.mul(61)).mul(3))).mul(0.22));

/** The lip, from its throat to its crown: scale, blue, purple, straw, steel. */
export const lipPaint = (place: TunnelPlace): Node<"vec3"> => {
  const uneven = tongues(place).toVar();
  // Each sheet has been hot in its own way
  const section = sin(
    place.angle.div(SECTION_RADIANS).add(0.5).floor().mod(SECTIONS).mul(12.99),
  ).mul(0.03);
  const out = place.radius.add(uneven.mul(0.02)).add(section).toVar();
  const color = mix(SCALED, BLUED, smoothstep(1.76, 1.82, out)).toVar();

  color.assign(mix(color, PURPLED, smoothstep(1.85, 1.92, out)));
  color.assign(mix(color, STRAW, smoothstep(1.93, 2, out)));
  color.assign(mix(color, BARE, smoothstep(2.04, 2.15, out)));

  const away = abs(toJoint(place, SECTION_RADIANS));
  const lee = smoothstep(LEE_METERS, STRAP_HALF_METERS, away).mul(
    smoothstep(STRAP_HALF_METERS - 0.004, STRAP_HALF_METERS, away),
  );
  const soot = smoothstep(0.1, 0.9, uneven)
    .mul(smoothstep(2.17, 1.9, place.radius))
    .mul(0.75)
    .max(lee.mul(0.85));

  return mix(
    color.mul(mix(float(1), float(SOOT_LEFT), soot)),
    color.add(STRAP),
    strapAt(place),
  );
};

/**
 * How hot the lip is from place to place, about 1: less at its joints, where
 * the steel is double, and in tongues where the gas has kept closer.
 */
export const lipHeatOn = (place: TunnelPlace): Node<"float"> => {
  const away = abs(toJoint(place, SECTION_RADIANS));
  const sheet = smoothstep(STRAP_HALF_METERS, 0.3, away).mul(0.6).add(0.6);

  return mix(sheet, float(STRAP_HEAT), strapAt(place)).mul(
    tongues(place).mul(0.26).add(1),
  );
};

/**
 * The straps along the liner: how much brighter than its paint they are, less
 * than 0 at a bolt's hole or beside them.
 */
export const spliceAt = (place: TunnelPlace): Node<"float"> => {
  const aside = toJoint(place, SPLICE_RADIANS).toVar();
  const along = place.depth
    .div(BOLT_PITCH_METERS)
    .fract()
    .sub(0.5)
    .mul(BOLT_PITCH_METERS);
  const slot = aside.abs().sub(0.024);
  const bolt = smoothstep(
    0.016,
    0.01,
    slot.mul(slot).add(along.mul(along).mul(0.35)).sqrt(),
  );
  const strap = smoothstep(
    SPLICE_HALF_METERS,
    SPLICE_HALF_METERS - 0.006,
    aside.abs(),
  );

  return strap.mul(bolt.mul(-1.5).add(0.8));
};
