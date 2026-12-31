import type { Reach } from "../flight/Rules";
import type { MissileKind } from "../net/messages";

/** From where a launch is allowed, as `crates/combat/src/missile.rs`. */
type Bounds = { least: number; most: number; coneRadians: number };

const BOUNDS: Readonly<Record<MissileKind, Bounds>> = {
  aam_long_range: { least: 600, most: 70_000, coneRadians: Math.PI },
  aam_short_range: { least: 300, most: 35_000, coneRadians: Math.PI },
};

/** How much farther off what is straight behind has to be, as `BEHIND_METERS` there. */
const BEHIND_METERS = 2200;

/** What the scale shows over the farthest launch, as a share of it. */
const OVER = 1.25;

export type Refusal =
  | "TOO CLOSE"
  | "TOO FAR"
  | "OFF AXIS"
  | "NO TRACK"
  | "NO HEAT";

/** What a launch now would come to, once there is a lock. */
export type Cue = "SHOOT" | "IN RANGE" | "TOO FAR";

/** A launch zone on a scale from 0, at the foot, to 1. */
export type LaunchZone = {
  least: number;
  most: number;
  target: number;
};

/** How a target lies for the chosen missile. */
export type Launch = {
  /** Null while nothing tells how far it is */
  zone: LaunchZone | null;
  /** What to do with a lock */
  cue: Cue;
  /** Why nothing can be launched at the target, or null */
  refusal: Refusal | null;
};

type Aimed = {
  meters: number | null;
  /** From how far the missile gets to it, once that is worked out */
  reach: Readonly<Reach> | null;
  sensors: Readonly<{ radar: boolean; infrared: boolean; das: boolean }>;
};

/** By the bounds of a launch, which stay as they are however the jets fly. */
const zoneOf = (
  { least, most }: Pick<Bounds, "least" | "most">,
  meters: number | null,
): LaunchZone | null => {
  if (meters === null) return null;

  const top = most * OVER;

  return {
    least: least / top,
    most: most / top,
    target: Math.min(meters / top, 1),
  };
};

/** The nearest launch at what is so far off the nose. */
const leastAt = ({ least }: Bounds, offNoseRadians: number): number => {
  const behind = offNoseRadians / (Math.PI / 2) - 1;

  return least + BEHIND_METERS * Math.min(Math.max(behind, 0), 1);
};

const cueOf = ({ meters, reach }: Pick<Aimed, "meters" | "reach">): Cue => {
  // With no range known, a lock is all there is to go by
  if (meters === null || !reach || meters <= reach.noEscapeMeters) {
    return "SHOOT";
  }

  return meters <= reach.mostMeters ? "IN RANGE" : "TOO FAR";
};

/**
 * Says how a target lies for a kind of missile.
 * @param offNoseRadians How far it is from where the nose points
 */
export const launchOf = (
  kind: MissileKind,
  aimed: Aimed,
  offNoseRadians: number,
): Launch => {
  const { most, coneRadians } = BOUNDS[kind];
  const least = leastAt(BOUNDS[kind], offNoseRadians);
  const { meters, sensors } = aimed;
  const refusalOf = (): Refusal | null => {
    if (meters !== null && meters < least) return "TOO CLOSE";
    if (meters !== null && meters > most) return "TOO FAR";
    if (offNoseRadians > coneRadians) return "OFF AXIS";
    const hasHeat = sensors.infrared || sensors.das;

    // A radar missile is told the way over the datalink, whatever has the jet
    if (kind === "aam_long_range") {
      return sensors.radar || hasHeat ? null : "NO TRACK";
    }

    return hasHeat ? null : "NO HEAT";
  };

  return {
    zone: zoneOf({ least, most }, meters),
    cue: cueOf(aimed),
    refusal: refusalOf(),
  };
};
