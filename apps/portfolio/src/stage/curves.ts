/** Kept between 0 and 1. */
export const share = (value: number): number => Math.min(1, Math.max(0, value));

/** From 0 to 1 and still at both ends. */
export const ease = (value: number): number => {
  const at = share(value);

  return at * at * (3 - 2 * at);
};

/** The same, softer: what a body does that must not be felt to start. */
export const easeSoftly = (value: number): number => {
  const at = share(value);

  return at * at * at * (at * (at * 6 - 15) + 10);
};

/** How far a moment is through a stretch of time, 0 before it and 1 after. */
export const during = (seconds: number, from: number, to: number): number =>
  share((seconds - from) / (to - from));

export const mix = (from: number, to: number, at: number): number =>
  from + (to - from) * at;
