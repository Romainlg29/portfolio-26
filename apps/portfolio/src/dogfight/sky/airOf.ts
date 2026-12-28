import { MathUtils, Vector3 } from "three";
import type { Sky } from "../net/messages";

/** The deck of a storm, as the rules have it in `crates/combat/src/sky.rs`. */
export const DECK = { baseMeters: 5200, topMeters: 8000 } as const;
/** Over so many metres of cloud its light turns from what is below to above. */
const RIM_METERS = 500;
/** How far is seen in the midst of a cloud. */
const IN_CLOUD_METERS = 180;

/** What the air is like where the eye is, and what lights it. */
export type Air = {
  /** Straight from the sun, or by night from the moon */
  readonly sun: Vector3;
  readonly horizon: Vector3;
  readonly zenith: Vector3;
  /** Of what the whole sky gives by day */
  readonly sky: Vector3;
  /** What is white, as it is seen: vapour, foam and smoke */
  readonly white: Vector3;
  /** Metres in which two thirds of what is seen is lost */
  hazeMeters: number;
  /** How bright the stars are, 0 to 1 */
  stars: number;
};

type Look = Readonly<
  Record<
    "sun" | "horizon" | "zenith" | "sky" | "white",
    readonly [number, number, number]
  > & { hazeMeters: number; stars: number }
>;

/** A clear afternoon. */
export const CLEAR_DAY: Look = {
  sun: [1, 0.93, 0.82],
  horizon: [0.74, 0.97, 1.2],
  zenith: [0.035, 0.17, 0.66],
  sky: [1, 1, 1],
  white: [1, 0.93, 0.82],
  hazeMeters: 62_000,
  stars: 0,
};

/** The moon is full, or there would be nothing to fly by. */
const CLEAR_NIGHT: Look = {
  sun: [0.1, 0.125, 0.165],
  horizon: [0.04, 0.062, 0.105],
  zenith: [0.004, 0.009, 0.028],
  sky: [0.085, 0.1, 0.13],
  white: [0.1, 0.125, 0.165],
  hazeMeters: 62_000,
  stars: 1,
};

const UNDER_STORM: Look = {
  sun: [0.03, 0.03, 0.03],
  horizon: [0.3, 0.35, 0.39],
  zenith: [0.13, 0.155, 0.185],
  sky: [0.95, 0.85, 0.72],
  white: [0.36, 0.4, 0.44],
  hazeMeters: 15_000,
  stars: 0,
};

const UNDER_NIGHT_STORM: Look = {
  sun: [0.004, 0.004, 0.005],
  horizon: [0.026, 0.033, 0.043],
  zenith: [0.01, 0.013, 0.02],
  sky: [0.07, 0.072, 0.078],
  white: [0.03, 0.036, 0.047],
  hazeMeters: 13_000,
  stars: 0,
};

/** What a flash of lightning near by adds to it all. */
const FLASH = {
  horizon: [0.34, 0.39, 0.5],
  zenith: [0.26, 0.3, 0.4],
  sky: [0.8, 0.85, 1],
  white: [0.34, 0.38, 0.5],
} as const;

export const isDark = (sky: Sky): boolean =>
  sky === "night" || sky === "nightStorm";

export const isStormy = (sky: Sky): boolean =>
  sky === "storm" || sky === "nightStorm";

/** How much of a storm is over the eye: 1 under it, and 0 over its deck. */
export const stormOver = (sky: Sky, altitude: number): number =>
  isStormy(sky)
    ? 1 -
      MathUtils.smoothstep(
        altitude,
        DECK.topMeters - RIM_METERS,
        DECK.topMeters,
      )
    : 0;

/** How deep in the deck the eye is: 0 outside, 1 where nothing else is seen. */
export const depthInDeck = (sky: Sky, altitude: number): number => {
  if (!isStormy(sky)) return 0;

  const { baseMeters, topMeters } = DECK;
  const fromRim = Math.min(altitude - baseMeters, topMeters - altitude);

  return MathUtils.clamp(fromRim / RIM_METERS, 0, 1);
};

/** No heat comes through more cloud than this: `OPAQUE_METERS` of the rules. */
const OPAQUE_METERS = 500;

/**
 * Whether heat gets from one place to another, as `Sky::is_clear` of the rules has
 * it. It is for what the page draws by itself: the rules hide the rest.
 */
export const isClear = (
  sky: Sky,
  from: Readonly<Vector3>,
  to: Readonly<Vector3>,
): boolean => {
  if (!isStormy(sky)) return true;

  const low = Math.min(from.y, to.y);
  const high = Math.max(from.y, to.y);
  const inside =
    Math.min(high, DECK.topMeters) - Math.max(low, DECK.baseMeters);

  if (inside < 0) return true;

  // Level, all of the way is in there
  const share = high - low < 1 ? 1 : inside / (high - low);

  return from.distanceTo(to) * share < OPAQUE_METERS;
};

export const createAir = (): Air => ({
  sun: new Vector3(...CLEAR_DAY.sun),
  horizon: new Vector3(...CLEAR_DAY.horizon),
  zenith: new Vector3(...CLEAR_DAY.zenith),
  sky: new Vector3(...CLEAR_DAY.sky),
  white: new Vector3(...CLEAR_DAY.white),
  hazeMeters: CLEAR_DAY.hazeMeters,
  stars: CLEAR_DAY.stars,
});

const COLORS = ["sun", "horizon", "zenith", "sky", "white"] as const;
const LIT_BY_FLASH = ["horizon", "zenith", "sky", "white"] as const;
const other = new Vector3();

/** Where the eye is, and what there is round it. */
export type Whereabouts = {
  sky: Sky;
  altitude: number;
  /** How bright a stroke of lightning is just now, 0 to 1 */
  flash: number;
};

/**
 * Writes what the air is like where the eye is.
 * @hot
 */
export const writeAir = (
  air: Air,
  { sky, altitude, flash }: Whereabouts,
): Air => {
  const isNight = isDark(sky);
  const over = isNight ? CLEAR_NIGHT : CLEAR_DAY;
  const under = isNight ? UNDER_NIGHT_STORM : UNDER_STORM;
  const share = stormOver(sky, altitude);

  for (const name of COLORS) {
    air[name].fromArray(over[name]).lerp(other.fromArray(under[name]), share);
  }
  air.hazeMeters = MathUtils.lerp(over.hazeMeters, under.hazeMeters, share);
  air.stars = over.stars * (1 - share);

  if (flash > 0) {
    for (const name of LIT_BY_FLASH) {
      air[name].addScaledVector(other.fromArray(FLASH[name]), flash * share);
    }
  }

  // Whatever clouds are drawn: the rules let nothing be seen through them
  const inside = depthInDeck(sky, altitude);

  if (inside > 0) {
    air.hazeMeters = Math.exp(
      MathUtils.lerp(
        Math.log(air.hazeMeters),
        Math.log(IN_CLOUD_METERS),
        inside,
      ),
    );
    air.zenith.lerp(air.horizon, inside);
  }

  return air;
};

/** It rains harder the further down from the clouds. */
const RAIN_DEEPENS_METERS = 900;

/** How hard it rains at a height, 0 to 1. */
export const rainAt = (sky: Sky, altitude: number): number =>
  isStormy(sky)
    ? 1 -
      MathUtils.smoothstep(
        altitude,
        DECK.baseMeters - RAIN_DEEPENS_METERS,
        DECK.baseMeters + RIM_METERS,
      )
    : 0;
