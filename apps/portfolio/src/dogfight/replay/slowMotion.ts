/** Slower round the moment that a jet is lost at. */
const SLOW_FROM_SECONDS = -0.9;
const SLOW_UNTIL_SECONDS = 0.7;
const SLOW_PACE = 0.35;

/**
 * How fast a flight goes by round a loss.
 * @param secondsSince The loss, negative before it
 * @hot
 */
export const paceRound = (secondsSince: number): number =>
  secondsSince > SLOW_FROM_SECONDS && secondsSince < SLOW_UNTIL_SECONDS
    ? SLOW_PACE
    : 1;

/**
 * How fast it goes by where there can be several.
 * @hot
 */
export const paceAmong = (
  seconds: number,
  losses: readonly number[],
): number => {
  let pace = 1;

  for (const loss of losses) pace = Math.min(pace, paceRound(seconds - loss));

  return pace;
};
