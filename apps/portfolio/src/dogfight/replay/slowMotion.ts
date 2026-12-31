/** Slower round the moment that a jet is lost at. */
const SLOW_FROM_SECONDS = -0.9;
const SLOW_UNTIL_SECONDS = 0.7;
export const SLOW_PACE = 0.35;

/** A part of a flight, in seconds from its start. */
export type Span = { from: number; until: number };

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

/** When it is slow, each part once, however near to each other the losses are. */
export const mergeSlow = (losses: readonly number[]): readonly Span[] => {
  const spans: Span[] = [];

  for (const loss of losses.toSorted((one, other) => one - other)) {
    const from = loss + SLOW_FROM_SECONDS;
    const until = loss + SLOW_UNTIL_SECONDS;
    const before = spans.at(-1);

    if (before && before.until >= from) before.until = until;
    else spans.push({ from, until });
  }

  return spans;
};
