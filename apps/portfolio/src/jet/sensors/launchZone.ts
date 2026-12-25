import type { StoreKind } from "../hardpoints";
import type { Track } from "./tracks";

/** Where a missile can be launched from, by how far the target is. */
export type LaunchZone = {
  leastMeters: number;
  mostMeters: number;
  /** Nearer than this it cannot be outrun */
  noEscapeMeters: number;
};

/** Head on, high up. What is under a wing for the ground has none. */
const REACHES = new Map<StoreKind, LaunchZone>([
  [
    "aam_long_range",
    { leastMeters: 3000, mostMeters: 110_000, noEscapeMeters: 48_000 },
  ],
  [
    "aam_short_range",
    { leastMeters: 500, mostMeters: 24_000, noEscapeMeters: 9000 },
  ],
]);

/** Below this the air is thick, and a missile goes half as far. */
const THICK_AIR_METERS = 11_000;
const THICKEST = 0.45;
/** What a target that runs, or comes, takes off and adds. */
const CLOSURE_SCALE = 900;

/** The zone for a weapon and a target, or null for one not made for it. */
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
    mostMeters: reach.mostMeters * share,
    noEscapeMeters: reach.noEscapeMeters * share,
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
