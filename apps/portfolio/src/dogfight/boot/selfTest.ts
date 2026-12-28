/** What the helmet tries, and how many seconds into its test each is passed. */
export const TESTS = [
  { name: "DISPLAY", passedAt: 0.9 },
  { name: "TRACKER", passedAt: 1.6 },
  { name: "CAMERAS", passedAt: 2.3 },
  { name: "DATA LINK", passedAt: 3.1 },
] as const;

/** It takes as long as the rules count down before a fight. */
export const TEST_SECONDS = 4;
/** As far as it gets by itself: the link is only there with the other pilot. */
export const WAITS_AT_SECONDS = 2.7;

/** How many are passed so far into it. */
export const passedAt = (seconds: number): number =>
  TESTS.filter((test) => seconds >= test.passedAt).length;
