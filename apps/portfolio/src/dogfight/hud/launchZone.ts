import type { MissileKind } from "../net/messages";

/** Where a missile can be launched from, as `crates/combat/src/missile.rs`. */
type Reach = { least: number; most: number; coneRadians: number };

export const REACHES: Readonly<Record<MissileKind, Reach>> = {
  aam_long_range: { least: 1200, most: 70_000, coneRadians: 0.6 },
  aam_short_range: { least: 300, most: 5000, coneRadians: 0.9 },
};

/** What the scale shows over the farthest launch, as a share of it. */
const OVER = 1.25;

export type Refusal =
  | "TOO CLOSE"
  | "TOO FAR"
  | "OFF AXIS"
  | "NO RADAR"
  | "NO HEAT";

/** A launch zone on a scale from 0, at the foot, to 1. */
export type LaunchZone = {
  least: number;
  most: number;
  /** Where the target is on it, or null while nothing tells how far it is */
  target: number | null;
  /** Why the target cannot be locked, or null */
  refusal: Refusal | null;
};

type Aimed = {
  meters: number | null;
  sensors: Readonly<{ radar: boolean; infrared: boolean }>;
};

/**
 * Says how a target lies for a kind of missile.
 * @param offNoseRadians How far it is from where the nose points
 */
export const launchZoneOf = (
  kind: MissileKind,
  { meters, sensors }: Aimed,
  offNoseRadians: number,
): LaunchZone => {
  const { least, most, coneRadians } = REACHES[kind];
  const top = most * OVER;
  const refusalOf = (): Refusal | null => {
    if (meters !== null && meters < least) return "TOO CLOSE";
    if (meters !== null && meters > most) return "TOO FAR";
    if (offNoseRadians > coneRadians) return "OFF AXIS";
    if (kind === "aam_long_range") return sensors.radar ? null : "NO RADAR";

    return sensors.infrared ? null : "NO HEAT";
  };

  return {
    least: least / top,
    most: most / top,
    target: meters === null ? null : Math.min(meters / top, 1),
    refusal: refusalOf(),
  };
};
