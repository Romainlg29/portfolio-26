import { Vector3 } from "three";
import { shineEngines } from "@/hangar";
import type { EngineReadings } from "../engines";

/** What the flames and the hot metal behind them give, by their strength. */
const FLAME = new Vector3(1, 0.46, 0.16);
const HOT_METAL = new Vector3(1, 0.16, 0.03);
const FLAME_STRENGTH = 16;
const METAL_STRENGTH = 0.1;
/** Metal starts to glow, and is as hot as it gets without reheat. */
const GLOWS_KELVINS = 780;
const HOTTEST_KELVINS = 1080;
const SHORTEST_METERS = 0.9;
const FLAME_METERS = 3.4;
/** A flame is never quite steady. */
const FLICKER = 0.07;

const color = new Vector3();

/** How much a pipe glows by itself, 0 to 1. */
export const metalGlow = (kelvins: number): number =>
  Math.min(
    1,
    Math.max(0, (kelvins - GLOWS_KELVINS) / (HOTTEST_KELVINS - GLOWS_KELVINS)),
  ) ** 2;

export const flameMeters = (reheatShare: number): number =>
  SHORTEST_METERS + reheatShare * FLAME_METERS;

/**
 * Lights the hangar and the jet by the engines.
 * @param readings Null for engines that are off, and give none
 * @param seconds Any clock's, for the flicker
 * @returns The colour of the light, and its strength: the same object always
 * @hot
 */
export const lightByEngines = (
  readings: Readonly<EngineReadings> | null,
  seconds: number,
): Vector3 => {
  if (readings === null) {
    shineEngines(0, 0, 0, 1);

    return color.set(0, 0, 0);
  }

  const { exhaustKelvins, reheatShare } = readings;
  const flicker =
    1 +
    FLICKER *
      (Math.sin(seconds * 41) * 0.5 +
        Math.sin(seconds * 67.3) * 0.3 +
        Math.sin(seconds * 17.7) * 0.2);
  const flame = Math.sqrt(reheatShare) * FLAME_STRENGTH * flicker;

  color
    .copy(FLAME)
    .multiplyScalar(flame)
    .addScaledVector(HOT_METAL, metalGlow(exhaustKelvins) * METAL_STRENGTH);
  shineEngines(color.x, color.y, color.z, flameMeters(reheatShare));

  return color;
};
