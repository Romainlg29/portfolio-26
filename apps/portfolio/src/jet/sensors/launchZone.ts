import type { StoreKind } from "../hardpoints";
import type { Track } from "./tracks";

/** Where a missile can be launched from, by how far the target is. */
export type LaunchZone = {
  leastMeters: number;
  mostMeters: number;
  /** Nearer than this it cannot be outrun */
  noEscapeMeters: number;
};

type Farthest = LaunchZone & {
  /** The seeker takes no lock from farther */
  lockMeters: number;
};

/**
 * Head on at 11,000 m, as the fight's rules fly them (`crates/README.md`). What
 * is under a wing for the ground has none.
 */
const REACHES = new Map<StoreKind, Farthest>([
  [
    "aam_long_range",
    {
      leastMeters: 1200,
      mostMeters: 80_000,
      noEscapeMeters: 32_000,
      lockMeters: 70_000,
    },
  ],
  [
    "aam_short_range",
    {
      leastMeters: 300,
      mostMeters: 46_000,
      noEscapeMeters: 24_000,
      lockMeters: 5000,
    },
  ],
]);

/** Below this the air is thick, and a missile goes half as far. */
const THICK_AIR_METERS = 11_000;
const THICKEST = 0.45;
/** What a target that runs, or comes, takes off and adds. */
const CLOSURE_SCALE = 900;

/**
 * About the zone in the hangar's exercise, where no missile is flown: a fight has
 * `LaunchReach`. Null for a weapon that is not made for the target.
 */
export const launchZone = (
  weapon: StoreKind,
  { altitudeMeters, closureMetersPerSecond, kind }: Track,
): LaunchZone | null => {
  const reach = REACHES.get(weapon);

  if (!reach || kind === "groundRadar") return null;

  const height = Math.min(altitudeMeters / THICK_AIR_METERS, 1);
  const thinness = THICKEST + (1 - THICKEST) * height;
  const closing = Math.max(1 + closureMetersPerSecond / CLOSURE_SCALE, 0.4);
  const share = thinness * Math.min(closing, 1);

  return {
    leastMeters: reach.leastMeters,
    mostMeters: Math.min(reach.mostMeters * share, reach.lockMeters),
    noEscapeMeters: Math.min(reach.noEscapeMeters * share, reach.lockMeters),
  };
};

/** What the pilot is told of it, in a word or two. */
export const launchCue = (
  { leastMeters, mostMeters, noEscapeMeters }: LaunchZone,
  rangeMeters: number,
): string => {
  if (rangeMeters < leastMeters) return "TOO CLOSE";
  if (rangeMeters > mostMeters) return "TOO FAR";

  return rangeMeters <= noEscapeMeters ? "SHOOT" : "IN ZONE";
};
