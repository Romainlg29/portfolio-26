import { Vector3 } from "three";
import { shineEngines } from "@/hangar";
import { FLAME_COLORS } from "@/hangar/flameColors";
import {
  ENGINE_SIDES,
  type EngineReadings,
  type EngineSide,
  type JetEngineReadings,
} from "../engines";
import type { DrawnFlames } from "./flameFront";

/** What the flames give, and the hot metal behind them. */
const FLAME_LIGHT = new Vector3(...FLAME_COLORS.light);
const HOT_METAL = new Vector3(1, 0.16, 0.03);
const FLAME_STRENGTH = 13;
const METAL_STRENGTH = 0.1;
/** Metal starts to glow, and is as hot as it gets without reheat. */
const GLOWS_KELVINS = 780;
const HOTTEST_KELVINS = 1080;
const SHORTEST_METERS = 0.9;
const LONGEST_METERS = 6.3;
/** A flame is never quite steady. */
const FLICKER = 0.07;

/** What one engine gives: the colour and strength of its light, and its reach. */
export type EngineLight = { color: Vector3; meters: number };

/** What each engine gives, written in place. */
const lights: Readonly<Record<EngineSide, EngineLight>> = {
  left: { color: new Vector3(), meters: SHORTEST_METERS },
  right: { color: new Vector3(), meters: SHORTEST_METERS },
};
/** Apart in its flicker, for the two not to beat as one. */
const RIGHT_LATER_SECONDS = 3.1;

/** How much a pipe glows by itself, 0 to 1. */
export const metalGlow = (kelvins: number): number =>
  Math.min(
    1,
    Math.max(0, (kelvins - GLOWS_KELVINS) / (HOTTEST_KELVINS - GLOWS_KELVINS)),
  ) ** 2;

/** @hot */
const readLight = (
  { color }: EngineLight,
  { exhaustKelvins }: Readonly<EngineReadings>,
  drawnLight: number,
  seconds: number,
): void => {
  const flicker =
    1 +
    FLICKER *
      (Math.sin(seconds * 41) * 0.5 +
        Math.sin(seconds * 67.3) * 0.3 +
        Math.sin(seconds * 17.7) * 0.2);
  const flame = drawnLight * FLAME_STRENGTH * flicker;

  color
    .copy(FLAME_LIGHT)
    .multiplyScalar(flame)
    .addScaledVector(HOT_METAL, metalGlow(exhaustKelvins) * METAL_STRENGTH);
};

/**
 * Lights the hangar and the jet by the engines, each from its own side.
 * @param drawn Their flames as they are seen, which nothing is lit ahead of
 * @param seconds Any clock's, for the flicker
 * @returns What each gives: the same objects always
 * @hot
 */
export const lightByEngines = (
  readings: Readonly<JetEngineReadings>,
  drawn: DrawnFlames,
  seconds: number,
): typeof lights => {
  for (const side of ENGINE_SIDES) {
    const light = lights[side];
    const later = side === "right" ? RIGHT_LATER_SECONDS : 0;

    readLight(
      light,
      readings[side],
      drawn[side].light,
      seconds === 0 ? 0 : seconds + later,
    );
    light.meters = Math.min(
      LONGEST_METERS,
      Math.max(SHORTEST_METERS, drawn[side].meters),
    );
  }
  shineEngines(lights.left, lights.right);

  return lights;
};

/** Takes the light of both away. */
export const darkenEngines = (): typeof lights => {
  for (const side of ENGINE_SIDES) lights[side].color.set(0, 0, 0);
  shineEngines(lights.left, lights.right);

  return lights;
};
