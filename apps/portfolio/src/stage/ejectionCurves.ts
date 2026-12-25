import { during, ease } from "./curves";

/** The canopy's bolts, a beat, the seat's rocket, the dark, and the desk. */
export const ROCKET_SECONDS = 0.7;
export const DARK_SECONDS = 2.05;
export const WAKING_SECONDS = 3.1;

/** The highest the head goes, under the roof's beams. */
const RISE_METERS = 7.2;
/** Of a second, how long the bolts and the rocket shake at their hardest. */
const BOLTS_FADE = 0.16;
const ROCKET_FADE = 0.7;

const GRAVITY = 9.81;
/** What the bolts give the canopy: up, and back over the tail. */
const CANOPY_UP = 6.4;
const CANOPY_BACK = 9.5;
const CANOPY_TUMBLE_RADIANS = 3.6;
/** The bow goes up first, round the hinge, which then lets go too. */
const HINGE_LETS_GO_SECONDS = 0.14;

/** How far up the seat has thrown the head, in metres. @hot */
export const riseMeters = (seconds: number): number => {
  const at = during(seconds, ROCKET_SECONDS, DARK_SECONDS);

  // A rocket pushes from the first moment: no easing in
  return RISE_METERS * at ** 1.7;
};

/** How far the head has turned from the panel to the jet under it. @hot */
export const lookDownShare = (seconds: number): number =>
  ease(during(seconds, ROCKET_SECONDS + 0.12, ROCKET_SECONDS + 0.8));

/** How hard all shakes, 0 to 1. @hot */
export const ejectionShake = (seconds: number): number => {
  const bolts = seconds < 0 ? 0 : 0.45 * Math.exp(-seconds / BOLTS_FADE);
  const fired = seconds - ROCKET_SECONDS;
  const rocket = fired < 0 ? 0 : 0.35 + 0.65 * Math.exp(-fired / ROCKET_FADE);

  return Math.max(bolts, rocket);
};

/** The rocket's light over the window, 0 to 1. @hot */
export const flashShare = (seconds: number): number => {
  const fired = seconds - ROCKET_SECONDS;

  return fired < 0 ? 0 : Math.exp(-fired / 0.09);
};

/** Where a canopy that was jettisoned is, from its hinge. */
export type Fling = { up: number; back: number; tumbleRadians: number };

/** Writes where the canopy has flown. @hot */
export const flingCanopy = (seconds: number, into: Fling): void => {
  const at = Math.max(0, seconds - HINGE_LETS_GO_SECONDS);

  into.up = CANOPY_UP * at - (GRAVITY / 2) * at * at;
  into.back = CANOPY_BACK * at;
  into.tumbleRadians = CANOPY_TUMBLE_RADIANS * Math.max(0, seconds);
};
