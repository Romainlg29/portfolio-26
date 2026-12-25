import { uniform } from "three/tsl";
import { FLAME } from "./flameLines";

/** The exhaust tunnel, as `tools/hangar` builds it: on the jet's axis. */
export const TUNNEL = {
  mouthMeters: 12.2,
  heightMeters: 0.05,
  lengthMeters: 6.1,
  ribPitchMeters: 0.7,
  radiusMeters: 1.75,
  /** Its lamps' angles from level, the same in each quarter */
  lampDegrees: 35,
  /** The square frame round its mouth, which hides what is behind it */
  frameHalfWidthMeters: 2.85,
} as const;

/** How far the fire has gone in, from the mouth: less than 0 is not there. */
export const fireDepth = uniform(-5);
/** What the fire gives, 0 to 1 and a little more as it lights. */
export const fireStrength = uniform(0);
/** How hot the lip and the first ribs are, 0 to 1. */
export const lipHeat = uniform(0);
/** For what flickers: still when nothing burns. */
export const fireSeconds = uniform(0);
/** What the hangar's lamps give, 0 to 1: they dip as the reheat lights. */
export const lampsLeft = uniform(1);
/** The same of the work lamps before the mouth, for an eye with the fire in it. */
export const workLampsLeft = uniform(1);

/** From a nozzle's exit to the mouth. */
const TO_MOUTH_METERS = TUNNEL.mouthMeters - FLAME.exitMeters;
/** What is lit stops short of the flame's own ragged end. */
const SHORT_METERS = 0.3;
/** A flame that ends this far before the mouth gives it half its light. */
const HALF_METERS = 1.1;

/** A flame as it is drawn: what it gives, about 1, and where it ends. */
type SeenFlame = {
  readonly light: number;
  /** Behind its nozzle */
  readonly meters: number;
};

/** What burns before and in the tunnel, and what it has left. */
export type TunnelFire = {
  left: SeenFlame;
  right: SeenFlame;
  heatShare: number;
  seconds: number;
  /** How far the lamps have dipped, 0 to 1 */
  dip: number;
};

/** Of their light, what the lamps lose at the deepest of it: felt, no flash. */
const DEEPEST_DIP = 0.22;
/** Of the work lamps, what is lost to an eye beside a whole fire. */
const OUTSHONE = 0.75;

/** What the mouth gets of a flame: all of one that has come to it. */
const atMouth = ({ light, meters }: SeenFlame): number => {
  const gap = Math.max(0, TO_MOUTH_METERS - meters) / HALF_METERS;

  return light / (1 + gap * gap);
};

/** What the tunnel gets of both flames, about 1 for two whole ones. @hot */
export const warmthOf = ({
  left,
  right,
}: Readonly<Pick<TunnelFire, "left" | "right">>): number =>
  (atMouth(left) + atMouth(right)) / 2;

/**
 * Sets what is seen of the fire in the exhaust tunnel. It asks the flames as
 * they are drawn, and nothing else: its front is where they end, so the liner
 * lights up a ring after the other, and none before a flame is there.
 * @hot
 */
export const burnTunnel = (fire: Readonly<TunnelFire>): void => {
  const { left, right, heatShare, seconds, dip } = fire;

  fireDepth.value =
    Math.max(left.meters, right.meters) - TO_MOUTH_METERS - SHORT_METERS;
  fireStrength.value = warmthOf(fire);
  lipHeat.value = heatShare;
  fireSeconds.value = seconds;
  lampsLeft.value = 1 - DEEPEST_DIP * dip;
  workLampsLeft.value =
    lampsLeft.value * (1 - OUTSHONE * Math.min(1, fireStrength.value));
};
