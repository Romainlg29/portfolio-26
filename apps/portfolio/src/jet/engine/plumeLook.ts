import type { AfterburnerHooks } from "@aeronautic/afterburner";
import {
  atan,
  cos,
  exp,
  exp2,
  float,
  length,
  max,
  min,
  mix,
  smoothstep,
  uniform,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import type { QualityTier } from "@/quality";

type Emission = NonNullable<AfterburnerHooks["emission"]>;
type Radiance = NonNullable<AfterburnerHooks["radiance"]>;

/** Of the window's size, how large the plumes are marched. */
export const SCALES: Readonly<Record<QualityTier, number>> = {
  high: 0.5,
  medium: 0.4,
  low: 0.35,
};

/**
 * This jet's nozzles in reheat: their radius, gas that leaves above the air's
 * pressure, for its diamonds, little soot and much of a flame's own blue.
 */
export const NOZZLE = {
  nozzleRadiusM: 0.36,
  pressureRatio: 1.5,
  sootPerM: 0.16,
  bandStrength: 0.13,
  bandColor: "#5a63ff",
};

/**
 * An eye that has the hangar's lamps in it: the flames are held back, and end
 * where a photograph loses them.
 */
export const PROFILE = {
  exposure: 20,
  dryGlow: 0.035,
  coreScale: 0.62,
  spreadScale: 0.62,
  shockRelaxation: 1.1,
  shockPersistence: 1.8,
  // Its noise from place to place would be a comb on the diamonds' edges. What
  // is left goes from pixel to pixel, and `readPlumes` evens it out
  ditherScale: 0,
};

/** Of a nozzle's exit, how far behind it the first diamond is, and the next. */
const FIRST_RADII = 1.7;
const PITCH_RADII = { least: 2.1, most: 3.1 } as const;
/** Each cell is this much shorter for every one before it. */
const TIGHTENS = 0.045;
/** A diamond: how long before and behind its middle, in cells, and how wide. */
const DIAMOND = {
  ahead: 0.36,
  behind: 0.17,
  wide: 0.5,
  strength: 4.4,
} as const;
/** What each loses to the one before it, and after how many there is none. */
const FADING = { light: 0.34, width: 0.1, last: 6 } as const;
/** The hot thread the diamonds sit on, in nozzle radii. */
const CORE = { width: 0.24, strength: 0.75 } as const;
/** Farther on the fire is one long tongue, up to the tunnel. */
const TONGUE = { starts: 2, full: 8, ends: 24, strength: 0.75 } as const;

/** How far apart the diamonds are, in nozzle radii: more with the pressure. */
const pitchRadii = uniform(PITCH_RADII.most);

/**
 * Spaces the diamonds by the reheat, and has them come and go a little, as the
 * pressure in the pipe does.
 * @hot
 */
export const breathe = (reheatShare: number, seconds: number): void => {
  const steady =
    PITCH_RADII.least + (PITCH_RADII.most - PITCH_RADII.least) * reheatShare;

  pitchRadii.value =
    steady * (1 + 0.012 * Math.sin(seconds * 9.7) * Math.sin(seconds * 3.1));
};

/** The diamonds: lozenges sharp behind, each shorter and dimmer than the last. */
const diamondsAt = (
  behindExit: Node<"float">,
  aside: Node<"float">,
): Node<"float"> => {
  const along = behindExit.sub(FIRST_RADII).div(pitchRadii);
  const cells = along.mul(along.max(0).mul(TIGHTENS).add(1)).toVar();
  const index = cells.add(0.5).floor().max(0).toVar();
  const from = cells.sub(index);
  const length = from
    .greaterThan(0)
    .select(from.div(DIAMOND.behind), from.div(-DIAMOND.ahead));
  const width = exp(index.mul(-FADING.width)).mul(DIAMOND.wide);
  const inside = length.add(aside.div(width)).oneMinus();

  return inside
    .max(0)
    .pow(1.4)
    .mul(exp(index.mul(-FADING.light)))
    .mul(index.lessThan(FADING.last).select(1, 0))
    .mul(DIAMOND.strength);
};

/**
 * The colours of a clean flame: blue where the gas leaves, through a faint
 * violet to the orange of its soot. aeronautic's own gives the shape and its
 * turbulence; the diamonds are laid out here, for them to have a rhythm.
 */
const colorFlame: Emission = (light, { x, radial, context: { jet } }) => {
  const behindExit = x.div(jet.radius).toVar();
  const aside = radial.div(jet.radius).toVar();
  const leaves = smoothstep(0, 0.4, behindExit);
  const thread = exp2(aside.div(CORE.width).pow2().negate())
    .mul(exp(behindExit.mul(-0.11)))
    .mul(CORE.strength);
  const tongueWidth = behindExit.mul(0.018).add(0.34);
  const tongue = exp2(aside.div(tongueWidth).pow2().negate())
    .mul(smoothstep(TONGUE.starts, TONGUE.full, behindExit))
    .mul(smoothstep(TONGUE.full, TONGUE.ends, behindExit).oneMinus())
    .mul(TONGUE.strength);
  const aft = smoothstep(1, 9, behindExit).toVar();
  const mantle = mix(vec3(0.3, 0.46, 1.1), vec3(1, 0.3, 0.12), aft);
  // White hot at first, and as orange as the tongue at last
  const heat = mix(vec3(1, 0.6, 0.36), vec3(1, 0.32, 0.08), aft);
  const hot = heat
    .mul(diamondsAt(behindExit, aside).add(thread))
    .add(vec3(1, 0.22, 0.04).mul(tongue));

  return (
    light
      .mul(mantle)
      // Out of the lip it takes form, where a ray would graze its edge
      .mul(smoothstep(-0.3, 1.6, behindExit))
      // Lit with the reheat, as the gas is
      .add(hot.mul(leaves).mul(jet.bandStrength).mul(2.4))
  );
};

/** The flame holder up the pipe, in nozzle radii: two rings on ten arms. */
const HOLDER = { depth: 1.6, hub: 0.2, inner: 0.42, outer: 0.8, arms: 10 };
const RING_WIDTH = 0.045;

/** Dark metal across the fire, 1 where there is some. */
const holderAt = (place: Node<"vec2">, reach: Node<"float">): Node<"float"> => {
  const ring = (radius: number): Node<"float"> =>
    exp2(reach.sub(radius).div(RING_WIDTH).pow2().negate());
  const arms = smoothstep(
    0.86,
    0.97,
    cos(atan(place.y, place.x).mul(HOLDER.arms)),
  )
    .mul(smoothstep(0.3, 0.4, reach))
    .mul(smoothstep(0.8, 0.86, reach).oneMinus());
  const hub = smoothstep(
    HOLDER.hub - 0.04,
    HOLDER.hub + 0.04,
    reach,
  ).oneMinus();

  return max(max(ring(HOLDER.inner), ring(HOLDER.outer)), max(arms, hub));
};

/**
 * What is seen up a nozzle: the fire behind its holder, and the pipe's wall,
 * less hot to its lip. aeronautic's is one disc, too bright for an eye to see
 * anything in.
 */
const showPipe: Radiance = (light, { context: { jet }, origin, direction }) => {
  const isUpThePipe = direction.x.lessThan(-1e-4).and(origin.x.greaterThan(0));
  const along = min(direction.x, -1e-4).negate();
  const placeAt = (depth: number): Node<"vec2"> =>
    origin.yz
      .add(direction.yz.mul(origin.x.add(jet.radius.mul(depth)).div(along)))
      .div(jet.radius);
  const atLip = length(placeAt(0)).toVar();
  const place = placeAt(HOLDER.depth).toVar();
  const reach = length(place).toVar();
  const fire = mix(
    vec3(0.62, 0.36, 0.18),
    vec3(0.13, 0.045, 0.014),
    holderAt(place, reach),
  ).mul(exp2(reach.pow2().mul(-0.7)));
  // How far in a ray meets the wall, of the way to the holder
  const depth = atLip
    .oneMinus()
    .div(max(reach.sub(atLip), 1e-4))
    .clamp(0, 1);
  const wall = vec3(0.3, 0.1, 0.03).mul(
    mix(float(0.35), float(1.1), depth.pow2()),
  );
  const inside = mix(fire, wall, smoothstep(0.93, 1.05, reach));
  const share = smoothstep(0.96, 1.02, atLip)
    .oneMinus()
    .mul(isUpThePipe.select(1, 0));

  return light.mul(mix(vec3(1), inside, share));
};

/** One object always: another would have aeronautic compile its shader anew. */
export const HOOKS: AfterburnerHooks = {
  emission: colorFlame,
  radiance: showPipe,
};
