import { Vector3 } from "three";
import { shineEngines } from "@/hangar";
import {
  ENGINE_SIDES,
  type EngineReadings,
  type EngineSide,
  type JetEngineReadings,
} from "../engines";

/** What the flames and the hot metal behind them give, by their strength. */
const FLAME = new Vector3(1, 0.32, 0.06);
const HOT_METAL = new Vector3(1, 0.16, 0.03);
const FLAME_STRENGTH = 13;
const METAL_STRENGTH = 0.1;
/** Metal starts to glow, and is as hot as it gets without reheat. */
const GLOWS_KELVINS = 780;
const HOTTEST_KELVINS = 1080;
const SHORTEST_METERS = 0.9;
const FLAME_METERS = 5.4;
/** What the flash of their lighting adds to their light. */
const FLASH_GAIN = 1.3;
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

export const flameMeters = (reheatShare: number): number =>
  SHORTEST_METERS + reheatShare * FLAME_METERS;

/** @hot */
const readLight = (
  { color }: EngineLight,
  { exhaustKelvins, reheatShare }: Readonly<EngineReadings>,
  seconds: number,
  flash: number,
): void => {
  const flicker =
    1 +
    FLICKER *
      (Math.sin(seconds * 41) * 0.5 +
        Math.sin(seconds * 67.3) * 0.3 +
        Math.sin(seconds * 17.7) * 0.2);
  const flame =
    Math.sqrt(reheatShare) *
    FLAME_STRENGTH *
    flicker *
    (1 + flash * FLASH_GAIN);

  color
    .copy(FLAME)
    .multiplyScalar(flame)
    .addScaledVector(HOT_METAL, metalGlow(exhaustKelvins) * METAL_STRENGTH);
};

/**
 * Lights the hangar and the jet by the engines, each from its own side.
 * @param seconds Any clock's, for the flicker
 * @param flash What the reheat's lighting adds, 0 to 1
 * @returns What each gives: the same objects always
 * @hot
 */
export const lightByEngines = (
  readings: Readonly<JetEngineReadings>,
  seconds: number,
  flash = 0,
): typeof lights => {
  for (const side of ENGINE_SIDES) {
    const light = lights[side];
    const later = side === "right" ? RIGHT_LATER_SECONDS : 0;

    readLight(
      light,
      readings[side],
      seconds === 0 ? 0 : seconds + later,
      flash,
    );
    light.meters = flameMeters(readings[side].reheatShare);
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
