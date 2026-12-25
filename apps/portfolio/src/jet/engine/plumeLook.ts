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
import { flameColors } from "@/hangar/flameColors";
import type { QualityTier } from "@/quality";
import { LENGTH_CURVE, LIGHT_CURVE, LONGEST_RADII } from "./flameFront";
import { burnerOf, isDry, powerOf } from "./plumePower";

type Emission = NonNullable<AfterburnerHooks["emission"]>;
type Radiance = NonNullable<AfterburnerHooks["radiance"]>;

/** Of the window's size, how large the plumes are marched. */
export const SCALES: Readonly<Record<QualityTier, number>> = {
  high: 0.5,
  medium: 0.4,
  low: 0.35,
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

/** Of a nozzle's exit, how far behind it the first diamond is, in cells. */
const FIRST_CELLS = 0.5;
/** A cell, in nozzle radii, of the least reheat and of a whole one. */
const PITCH_RADII = { least: 1.35, whole: 3.05 } as const;
/** Each cell is this much shorter for every one before it. */
const TIGHTENS = 0.045;
/**
 * A diamond, in cells: the gas lights up behind a shock, and fades and narrows
 * from there. So its face is short and its tail long, with a small core in a
 * glow that has no edge: one with an edge is a kite laid on the flame.
 */
const DIAMOND = {
  face: 0.16,
  leans: 0.24,
  tail: 0.6,
  wide: 0.6,
  round: 0.5,
  glow: 3,
  core: 14,
  coreShare: 0.75,
  strength: 9,
} as const;
/** What each loses to the one before it. */
const FADING = { light: 0.58, width: 0.09 } as const;
/** How many there are: three of a half reheat, six of a whole one. */
const COUNT = { least: -2.2, byPower: 8.2 } as const;
/**
 * The fire itself, in nozzle radii: it fills the nozzle to its lip, has a hard
 * edge there and a torn one farther on, and stays apart from the other one.
 */
const BODY = {
  wide: 0.95,
  narrows: 0.02,
  narrowest: 0.62,
  edge: 0.07,
  softens: 0.03,
  softest: 0.38,
  ragged: 5,
  // How far its threads eat into it, and never out: past the volume that is
  // marched it would be cut off straight
  tears: 0.45,
} as const;
/** How bright it is: at the lip, and what is left of that far behind. */
const BODY_LIGHT = { root: 0.44, kept: 0.38, fades: 0.2 } as const;
/** Of its light, what its threads add and take. */
const THREADS_LIGHT = 0.75;
/** Of its length, where it starts to go out. */
const BODY_ENDS = 0.59;
/** The hot thread the diamonds sit on, in nozzle radii. */
const CORE = { width: 0.2, strength: 1.6, fades: 0.13 } as const;
/** How soon it whitens and cools, of a short flame and of a whole one. */
const RIPENS = { least: 0.5, byPower: 0.5 } as const;
/** The igniters' flash at the lip: how far it reaches, and its light. */
const FLASH = { radii: 1.7, strength: 4.5, upThePipe: 3 } as const;
/** Of the fire up a pipe, what is seen as soon as its fuel is lit. */
const PIPE_LEAST = 0.12;

/** The diamonds come and go a little, as the pressure in the pipe does. */
const breath = uniform(1);
/** The igniters' flash, 0 to 1. */
const flashNow = uniform(0);

/**
 * Has the diamonds move, and the igniters flash.
 * @hot
 */
export const breathe = (seconds: number, flash: number): void => {
  breath.value = 1 + 0.012 * Math.sin(seconds * 9.7) * Math.sin(seconds * 3.1);
  flashNow.value = flash;
};

/** A flame's numbers, by the power it is drawn at: `flameFront` has the same. */
const flameOf = (bandStrength: Node<"float">) => {
  const burner = burnerOf(bandStrength).toVar();
  const power = powerOf(burner).toVar();

  return {
    power,
    light: isDry(burner)
      .select(1, power.mul(power.mul(LIGHT_CURVE[1]).add(LIGHT_CURVE[0])))
      .toVar(),
    radii: isDry(burner)
      .select(1, power.mul(power.mul(LENGTH_CURVE[1]).add(LENGTH_CURVE[0])))
      .mul(LONGEST_RADII)
      .max(0.01)
      .toVar(),
  };
};

/**
 * The diamonds: lozenges with a sharp face, each shorter and dimmer than the
 * last. More fuel has them farther apart, and more of them.
 */
const diamondsAt = (
  behindExit: Node<"float">,
  aside: Node<"float">,
  power: Node<"float">,
): Node<"float"> => {
  const pitch = mix(
    float(PITCH_RADII.least),
    float(PITCH_RADII.whole),
    power,
  ).mul(breath);
  const along = behindExit.div(pitch).sub(FIRST_CELLS);
  const cells = along.mul(along.max(0).mul(TIGHTENS).add(1)).toVar();
  // Its middle leads its rim, as the shocks that meet there lean
  const led = cells.sub(aside.mul(DIAMOND.leans)).toVar();
  const index = led.add(DIAMOND.face).floor().max(0).toVar();
  const from = led.sub(index);
  const along01 = from
    .greaterThan(0)
    .select(from.div(DIAMOND.tail), from.div(-DIAMOND.face));
  const width = exp(index.mul(-FADING.width)).mul(DIAMOND.wide);
  const across01 = aside.div(width);
  // Between a lozenge and an egg
  const away = mix(
    along01.add(across01).pow2(),
    along01.mul(along01).add(across01.mul(across01)),
    DIAMOND.round,
  ).toVar();

  return exp2(away.mul(-DIAMOND.glow))
    .mul(1 - DIAMOND.coreShare)
    .add(exp2(away.mul(-DIAMOND.core)).mul(DIAMOND.coreShare))
    .mul(exp(index.mul(-FADING.light)))
    .mul(power.mul(COUNT.byPower).add(COUNT.least).sub(index).saturate())
    .mul(DIAMOND.strength);
};

/**
 * Threads drawn out along the gas, faster than an eye can follow one.
 * @returns -1 to 1, and 0 at the lip
 */
const threadsAt = (
  behindExit: Node<"float">,
  lateral: Node<"vec2">,
  seconds: Node<"float">,
): Node<"float"> => {
  const run = behindExit.mul(0.55).sub(seconds.mul(19));

  return sin(lateral.x.mul(4.7).add(sin(run).mul(1.6)))
    .mul(sin(lateral.y.mul(5.3).add(sin(run.mul(0.73).add(1.7)).mul(1.9))))
    .mul(smoothstep(1, 7, behindExit));
};

/**
 * The colours of the gas, its diamonds and its halo, as far as it has whitened
 * and cooled. They are the fuel's; with less of it a flame is lean.
 */
const colorsAt = (
  whitens: Node<"float">,
  cools: Node<"float">,
  power: Node<"float">,
) => {
  const { root, middle, end, leanEnd } = flameColors;
  const { hotRoot, hotEnd, haloRoot, haloEnd } = flameColors;
  const last = mix(leanEnd, end, smoothstep(0.45, 0.95, power));

  return {
    color: mix(mix(root, middle, whitens), last, cools),
    hot: mix(hotRoot, hotEnd, cools),
    halo: mix(haloRoot, haloEnd, cools),
  };
};

/**
 * A fire that fills its nozzle: blue white and hard-edged where it leaves,
 * white, then the colour its fuel has as it cools, ragged. aeronautic's own gives only its
 * eddies and a halo; body and diamonds are laid out here, for them to be dense
 * and to have a rhythm.
 */
const colorFlame: Emission = (light, sample) => {
  const { x, radial, across, halfWidth, lateral, context } = sample;
  const { jet, time } = context;
  const { power, light: brightness, radii } = flameOf(jet.bandStrength);
  const behindExit = x.div(jet.radius).toVar();
  const aside = radial.div(jet.radius).toVar();
  // The eddies push its edge about, but not at the lip
  const pushed = across.mul(halfWidth).div(jet.radius);
  const threads = threadsAt(behindExit, lateral.div(jet.radius), time).toVar();
  const torn = mix(aside, pushed, smoothstep(0.4, BODY.ragged, behindExit)).add(
    threads.negate().max(0).mul(BODY.tears),
  );
  const wide = behindExit.mul(-BODY.narrows).add(BODY.wide).max(BODY.narrowest);
  const edge = behindExit.mul(BODY.softens).add(BODY.edge).min(BODY.softest);
  const inside = smoothstep(wide.add(edge), wide.sub(edge), torn);
  const left = smoothstep(radii.mul(BODY_ENDS), radii, behindExit)
    .oneMinus()
    .toVar();
  const lasts = exp(behindExit.mul(-BODY_LIGHT.fades))
    .mul(1 - BODY_LIGHT.kept)
    .add(BODY_LIGHT.kept)
    .mul(left)
    .mul(BODY_LIGHT.root);
  const core = exp2(aside.div(CORE.width).pow2().negate())
    .mul(exp(behindExit.mul(-CORE.fades)))
    .mul(left)
    .mul(CORE.strength);
  const body = inside.mul(lasts).mul(threads.mul(THREADS_LIGHT).add(1));
  // Its outside cools first, and a short one sooner
  const cooled = behindExit
    .add(aside.mul(1.8))
    .div(power.mul(RIPENS.byPower).add(RIPENS.least));
  const whitens = smoothstep(1, 4.4, cooled);
  const cools = smoothstep(2.8, 9, cooled).toVar();
  const { color, hot, halo } = colorsAt(whitens, cools, power);
  const own = color
    .mul(body)
    .add(hot.mul(diamondsAt(behindExit, aside, power).add(core).mul(inside)))
    .mul(brightness)
    .add(
      vec3(0.9, 0.95, 1.3).mul(
        exp2(behindExit.div(FLASH.radii).pow2().negate())
          .mul(inside)
          .mul(flashNow.mul(FLASH.strength)),
      ),
    );

  return (
    light
      .mul(halo)
      .mul(smoothstep(0, 2.5, behindExit).mul(0.3))
      .mul(brightness)
      .mul(smoothstep(radii.mul(1.2), radii.mul(0.7), behindExit))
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
    flameColors.pipe,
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
  const burning = flameOf(jet.bandStrength);
  const share = smoothstep(0.96, 1.02, atLip)
    .oneMinus()
    .mul(isUpThePipe.select(1, 0));

  const burns = burning.light
    .max(PIPE_LEAST)
    .add(flashNow.mul(FLASH.upThePipe));

  return light.mul(mix(vec3(1), inside.mul(burns), share));
};

/** One object always: another would have aeronautic compile its shader anew. */
export const HOOKS: AfterburnerHooks = {
  emission: colorFlame,
  radiance: showPipe,
};
