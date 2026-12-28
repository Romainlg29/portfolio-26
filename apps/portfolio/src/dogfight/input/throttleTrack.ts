import { FULL_THROTTLE } from "./PilotInput";

/** Dry thrust has this much of the way, and reheat all that is above it. */
export const DRY_SHARE = 0.78;
/** A thumb goes this much farther to get past the stop between them. */
export const STOP_PIXELS = 16;

const limit = (value: number, least: number, most: number): number =>
  Math.min(Math.max(value, least), most);

/** How far up its way the lever is, from 0 to 1. */
export const shareOfThrottle = (throttle: number): number =>
  limit(
    throttle <= 1
      ? throttle * DRY_SHARE
      : DRY_SHARE + ((throttle - 1) / (FULL_THROTTLE - 1)) * (1 - DRY_SHARE),
    0,
    1,
  );

const throttleAt = (share: number): number =>
  share <= DRY_SHARE
    ? share / DRY_SHARE
    : 1 + ((share - DRY_SHARE) / (1 - DRY_SHARE)) * (FULL_THROTTLE - 1);

type Slide = {
  /** The throttle as the thumb came down */
  from: number;
  /** How far the thumb has gone since */
  upPixels: number;
  /** How long the lever's way is */
  lengthPixels: number;
};

/**
 * Where a thumb has slid the throttle to. It goes on from where the lever was,
 * wherever the thumb came down, and stops where reheat begins, both ways.
 */
export const slideThrottle = ({
  from,
  upPixels,
  lengthPixels,
}: Slide): number => {
  if (lengthPixels <= 0) return from;

  const start = shareOfThrottle(from) * lengthPixels;
  const stop = DRY_SHARE * lengthPixels;
  let at = start + upPixels;

  if (start <= stop && at > stop) at = Math.max(at - STOP_PIXELS, stop);
  else if (start > stop && at < stop) at = Math.min(at + STOP_PIXELS, stop);

  return throttleAt(limit(at / lengthPixels, 0, 1));
};
