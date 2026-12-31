import type { Span } from "../../replay/slowMotion";

type Place = { left: string; width: string };

/** Where a moment is on a strip, in percent of it. */
export const shareOf = (seconds: number, { from, until }: Span): number =>
  Math.min(Math.max((seconds - from) / (until - from), 0), 1) * 100;

export const placeOf = (from: number, until: number, strip: Span): Place => ({
  left: `${shareOf(from, strip)}%`,
  width: `${shareOf(until, strip) - shareOf(from, strip)}%`,
});

/** Which moment is under the pointer. */
export const secondsUnder = (
  bar: HTMLElement,
  clientX: number,
  { from, until }: Span,
): number => {
  const { left, width } = bar.getBoundingClientRect();

  return from + ((clientX - left) / width) * (until - from);
};

/** The same of a moment that has no length. */
export const pointOf = (seconds: number, strip: Span): Pick<Place, "left"> => ({
  left: `${shareOf(seconds, strip)}%`,
});
