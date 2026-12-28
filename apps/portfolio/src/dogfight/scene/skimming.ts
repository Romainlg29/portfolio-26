/** Higher over the water than this a jet leaves it alone. */
export const SKIMS_UNDER_METERS = 40;
/** The pressure of its wings and its wash grow with its speed. */
const TOUCHES_FROM_SPEED = 80;
const TOUCHES_FULLY_SPEED = 260;
/** Lower counts for more than half as low. */
const NEARNESS_POWER = 1.3;
/** Without reheat, of all that a jet can stir up. */
const DRY_SHARE = 0.7;
/** The lever's travel into the reheat, over 1. */
const REHEAT_TRAVEL = 0.1;
/** Lower than this, what the wind takes off the waves passes the canopy. */
const MIST_UNDER_METERS = 14;

const toShare = (value: number): number => Math.min(Math.max(value, 0), 1);

const smooth = (share: number): number => share * share * (3 - 2 * share);

/** How a jet goes by over the water. */
export type Skim = {
  heightMeters: number;
  speedMetersPerSecond: number;
  /** 1 is all without reheat */
  throttle: number;
};

/**
 * How much a jet stirs up the water under it.
 * @returns 0 for none, to 1 for one that is as low, as fast and as loud as can be
 * @hot
 */
export const skimmingOf = ({
  heightMeters,
  speedMetersPerSecond,
  throttle,
}: Readonly<Skim>): number => {
  const nearness = toShare(1 - heightMeters / SKIMS_UNDER_METERS);
  const speed = toShare(
    (speedMetersPerSecond - TOUCHES_FROM_SPEED) /
      (TOUCHES_FULLY_SPEED - TOUCHES_FROM_SPEED),
  );
  const reheat = toShare((throttle - 1) / REHEAT_TRAVEL);

  return (
    nearness ** NEARNESS_POWER *
    smooth(speed) *
    (DRY_SHARE + (1 - DRY_SHARE) * reheat)
  );
};

/**
 * How much mist goes by the canopy, 0 to 1.
 * @hot
 */
export const mistOf = ({
  heightMeters,
  speedMetersPerSecond,
}: Readonly<Skim>): number =>
  toShare(1 - heightMeters / MIST_UNDER_METERS) *
  toShare(speedMetersPerSecond / TOUCHES_FULLY_SPEED);
