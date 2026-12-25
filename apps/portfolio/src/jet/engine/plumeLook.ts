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
  sin,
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
  sootPerM: 0.3,
  // Eddies that tear its edge, more of it the farther it has gone
  turbulence: 1.5,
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
  // Or a half reheat would be brighter than a full one
  adaptation: 0.05,
  coreScale: 0.62,
  spreadScale: 0.62,
  shockRelaxation: 1.1,
  shockPersistence: 1.8,
  // Eddies drawn out along the gas, as a fast one's are
  eddyStretch: 5,
  // Its noise from place to place would be a comb on the diamonds' edges. What
  // is left goes from pixel to pixel, and `readPlumes` evens it out
  ditherScale: 0,
};

/** Of a nozzle's exit, how far behind it the first diamond is, and the next. */
const FIRST_RADII = 1.5;
const PITCH_RADII = { least: 2.2, most: 3.2 } as const;
/** Each cell is this much shorter for every one before it. */
const TIGHTENS = 0.05;
/** A diamond: how long before and behind its middle, in cells, and how wide. */
const DIAMOND = {
  ahead: 0.6,
  behind: 0.22,
  wide: 0.74,
  strength: 13,
} as const;
/** What each loses to the one before it, and after how many there is none. */
const FADING = { light: 0.72, width: 0.1, last: 5 } as const;
/**
 * The fire itself, in nozzle radii: it fills the nozzle to its lip, has a hard
 * edge there and a ragged one farther on, and goes into the tunnel thick.
 */
const BODY = {
  wide: 0.95,
  widens: 0.036,
  edge: 0.07,
  softens: 0.017,
  softest: 0.34,
  ragged: 5,
} as const;
/** How bright it is: at the lip, and what is left of that far behind. */
const BODY_LIGHT = { root: 0.78, kept: 0.22, fades: 0.26 } as const;
const BODY_ENDS = { starts: 20, ends: 34 } as const;
/** The hot thread the diamonds sit on, in nozzle radii. */
const CORE = { width: 0.42, strength: 0.5, fades: 0.17 } as const;
/** Its colours: a flame's own blue, white, then soot's orange, by the light. */
const ROOT_COLOR = vec3(0.3, 0.6, 1.75);
const WHITE_COLOR = vec3(1.2, 0.58, 0.2);
const SOOT_COLOR = vec3(1.3, 0.12, 0);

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

/** Threads drawn out along the gas, faster than an eye can follow one. */
const threadsAt = (
  behindExit: Node<"float">,
  lateral: Node<"vec2">,
  seconds: Node<"float">,
): Node<"float"> => {
  const run = behindExit.mul(0.55).sub(seconds.mul(19));

  return sin(lateral.x.mul(7.3).add(sin(run).mul(1.1)))
    .mul(sin(lateral.y.mul(8.1).add(sin(run.mul(0.73).add(1.7)).mul(1.3))))
    .mul(smoothstep(0.5, 7, behindExit).mul(0.6))
    .add(1);
};

/**
 * A fire that fills its nozzle: blue white and hard-edged where it leaves,
 * white, then the orange of its soot, ragged. aeronautic's own gives only its
 * eddies and a halo; body and diamonds are laid out here, for them to be dense
 * and to have a rhythm.
 */
const colorFlame: Emission = (light, sample) => {
  const { x, radial, across, halfWidth, lateral, context } = sample;
  const { jet, time } = context;
  const behindExit = x.div(jet.radius).toVar();
  const aside = radial.div(jet.radius).toVar();
  // The eddies push its edge about, but not at the lip
  const pushed = across.mul(halfWidth).div(jet.radius);
  const torn = mix(aside, pushed, smoothstep(0.4, BODY.ragged, behindExit));
  const wide = behindExit.mul(BODY.widens).add(BODY.wide);
  const edge = behindExit.mul(BODY.softens).add(BODY.edge).min(BODY.softest);
  const inside = smoothstep(wide.add(edge), wide.sub(edge), torn);
  const lasts = exp(behindExit.mul(-BODY_LIGHT.fades))
    .mul(1 - BODY_LIGHT.kept)
    .add(BODY_LIGHT.kept)
    .mul(smoothstep(BODY_ENDS.starts, BODY_ENDS.ends, behindExit).oneMinus())
    .mul(BODY_LIGHT.root);
  const core = exp2(aside.div(CORE.width).pow2().negate())
    .mul(exp(behindExit.mul(-CORE.fades)))
    .mul(CORE.strength);
  const body = inside
    .mul(lasts)
    .mul(threadsAt(behindExit, lateral.div(jet.radius), time));
  // Its outside cools first
  const cooled = behindExit.add(aside.mul(1.8));
  const whitens = smoothstep(1, 4.4, cooled);
  const reddens = smoothstep(2.8, 9, cooled).toVar();
  const color = mix(mix(ROOT_COLOR, WHITE_COLOR, whitens), SOOT_COLOR, reddens);
  const hot = mix(vec3(0.95, 0.88, 1), vec3(1.3, 0.24, 0.02), reddens);
  const own = color
    .mul(body)
    .add(hot.mul(diamondsAt(behindExit, aside).add(core).mul(inside)));

  return (
    light
      .mul(mix(vec3(0.3, 0.46, 1.1), vec3(1, 0.24, 0.02), reddens))
      .mul(smoothstep(0, 2.5, behindExit).mul(0.5))
      // Lit with the reheat, as the gas is
      .add(
        own
          .mul(smoothstep(0, 0.12, behindExit))
          .mul(jet.bandStrength)
          .mul(2.4),
      )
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
