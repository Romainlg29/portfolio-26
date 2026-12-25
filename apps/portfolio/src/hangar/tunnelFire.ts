import { uniform } from "three/tsl";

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
export const fireDepth = uniform(-2);
/** What the fire gives, 0 to 1 and a little more as it lights. */
export const fireStrength = uniform(0);
/** How hot the lip and the first ribs are, 0 to 1. */
export const lipHeat = uniform(0);
/** For what flickers: still when nothing burns. */
export const fireSeconds = uniform(0);
/** What the hangar's lamps give, 0 to 1: they dip as the reheat lights. */
export const lampsLeft = uniform(1);

/** Where the fire's front stands with no reheat, and with all of it. */
const FRONT_OUT_METERS = -2;
const FRONT_IN_METERS = 8.5;

/** What burns in the tunnel, and what it has left. */
export type TunnelFire = {
  /** How much of the reheat is lit, 0 to 1 */
  reheatShare: number;
  /** What its lighting adds, 0 to 1, for a moment */
  flash: number;
  heatShare: number;
  seconds: number;
  /** How far the lamps have dipped, 0 to 1 */
  dip: number;
};

/** Of their light, what the lamps lose at the deepest of it: felt, no flash. */
const DEEPEST_DIP = 0.22;

/**
 * Sets what is seen of the fire in the exhaust tunnel. Its front goes in with
 * the reheat, so the liner lights up a ring after the other.
 * @hot
 */
export const burnTunnel = ({
  reheatShare,
  flash,
  heatShare,
  seconds,
  dip,
}: Readonly<TunnelFire>): void => {
  fireDepth.value =
    FRONT_OUT_METERS + (FRONT_IN_METERS - FRONT_OUT_METERS) * reheatShare;
  fireStrength.value = Math.sqrt(reheatShare) * (1 + flash);
  lipHeat.value = heatShare;
  fireSeconds.value = seconds;
  lampsLeft.value = 1 - DEEPEST_DIP * dip;
};
