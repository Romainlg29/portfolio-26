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
  spreadScale: 0.8,
  shockRelaxation: 1.1,
  shockPersistence: 1.8,
  // Its noise from place to place would be a comb on the diamonds' edges. What
  // is left goes from pixel to pixel, and `readPlumes` evens it out
  ditherScale: 0,
};

/** The hot core that goes from a diamond to the next, in nozzle radii. */
const CORE = { thinnest: 0.1, widest: 0.2, strength: 2.4 } as const;
/** Between the diamonds it is this much dimmer than in them. */
const CORE_BETWEEN = 0.35;
/** Where in a cell a diamond is, behind the shock that starts it. */
const DIAMOND_AT = 0.36;
/** What each diamond loses to the one before it, in light and in width. */
const FADING = { light: 0.6, width: 0.16 } as const;

/**
 * The colours of a clean flame: a blue of burning gas that turns to a faint
 * pink, round a core as orange as its soot. aeronautic's own gives the shape
 * and the shocks; a thread of light joins them, as one jet has them all.
 */
const colorFlame: Emission = (light, { x, radial, context: { jet } }) => {
  const cells = x.div(jet.shockSpacing).sub(jet.firstDisk).toVar();
  const down = max(cells, 0).toVar();
  const wave = cos(cells.sub(DIAMOND_AT).mul(Math.PI * 2))
    .mul(0.5)
    .add(0.5)
    .toVar();
  const width = mix(float(CORE.thinnest), float(CORE.widest), wave)
    .mul(exp(down.mul(-FADING.width)))
    .mul(jet.radius);
  const core = exp2(radial.div(width).pow2().negate())
    .mul(wave.mul(wave).add(CORE_BETWEEN))
    .mul(exp(down.mul(-FADING.light)))
    .mul(smoothstep(-0.7, 0.3, cells));
  const aft = smoothstep(-0.4, 2.2, cells);
  const mantle = mix(vec3(0.36, 0.5, 1), vec3(0.95, 0.38, 0.42), aft);
  const heat = mix(vec3(1, 0.42, 0.2), vec3(1, 0.24, 0.05), aft);

  return (
    light
      .mul(mantle)
      // Out of the lip it takes form, where a ray would graze its edge
      .mul(smoothstep(0, jet.radius.mul(0.3), x))
      // Lit with the reheat, as the gas is
      .add(heat.mul(core).mul(jet.bandStrength).mul(CORE.strength))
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
