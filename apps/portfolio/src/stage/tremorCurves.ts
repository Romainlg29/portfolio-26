import type { StationName } from "@/router";
import { during, share } from "./curves";

/** What a jet that stands on its wheels gives at full dry thrust, and burning. */
const DRY = 0.3;
const REHEAT = 0.55;
/** Under this throttle nothing is felt: an idling jet hums, and no more. */
const FELT_FROM = 0.2;
const DRY_FULL = 1;
/** What lighting the reheat adds, for how long. */
const KICK = 0.45;
export const KICK_SECONDS = 0.45;

/** Of what shakes the jet, what comes to each place. */
const FELT_AT: Readonly<Record<StationName, number>> = {
  // The seat takes most of it: the screens are read from there
  cockpit: 0.35,
  jet: 0.55,
  doors: 0.3,
  desk: 0.16,
  // A page is read there
  console: 0,
};
const BEHIND_THE_JET = 1.25;

/** How much of the tremor is felt from a place. */
export const feltAt = (place: StationName, isBehind: boolean): number =>
  place === "jet" && isBehind ? BEHIND_THE_JET : FELT_AT[place];

/**
 * How hard the engines shake the hangar, 0 for engines at idle.
 * @param secondsLit Since the reheat came on
 * @hot
 */
export const engineShake = (
  throttle: number,
  reheatShare: number,
  secondsLit: number,
): number => {
  const dry = during(throttle, FELT_FROM, DRY_FULL);
  const kick =
    reheatShare > 0 ? Math.exp(-Math.max(0, secondsLit) / KICK_SECONDS) : 0;

  return DRY * dry * dry + REHEAT * share(reheatShare) + KICK * kick;
};

/**
 * A noise with no beat to be heard in it, from -1 to 1: four waves whose
 * lengths have nothing in common, all too quick for the eye to follow.
 * @param channel Another noise for each whole number
 * @hot
 */
export const rumble = (seconds: number, channel: number): number => {
  const at = seconds + channel * 7.31;

  return (
    Math.sin(at * 61.7) * 0.38 +
    Math.sin(at * 83.9 + channel) * 0.29 +
    Math.sin(at * 109.3 + 2.1) * 0.2 +
    Math.sin(at * 37.1 + 0.7) * 0.13
  );
};

/** The most the monitors dim by, as the jet's generators drag on the mains. */
const DIP = 0.5;

/** What is left of the mains for the desk's monitors. @hot */
export const mainsLeft = (strength: number, seconds: number): number =>
  1 - DIP * strength * (0.5 + 0.5 * rumble(seconds * 0.35, 9));
