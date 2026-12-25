/** What the browser tells of the network, where it does. */
type NetworkInformation = {
  saveData?: boolean;
  /** Megabits a second, 10 at most */
  downlink?: number;
};

/** One of the page's own files, as the browser timed it. */
type TimedFile = Pick<
  PerformanceResourceTiming,
  "transferSize" | "requestStart" | "responseEnd"
>;

/** Smaller files are all waiting, and tell nothing. */
const LEAST_BYTES = 30_000;
/**
 * Enough for the next level in some four seconds, megabits a second. Nobody
 * waits for it, as the picture is there; and what a line of 5 gives the first
 * files is a little under 5.
 */
const FAST_MEGABITS = 2.5;
const BITS = 8;

/**
 * What came each second, all files together, in megabits; null when none was
 * fetched, as in a second visit.
 */
export const measureMegabits = (files: readonly TimedFile[]): number | null => {
  const large = files.filter(({ transferSize }) => transferSize >= LEAST_BYTES);

  if (large.length === 0) return null;

  const bytes = large.reduce((sum, file) => sum + file.transferSize, 0);
  const start = Math.min(...large.map((file) => file.requestStart));
  const end = Math.max(...large.map((file) => file.responseEnd));

  return (bytes * BITS) / 1000 / Math.max(end - start, 1);
};

/**
 * Whether what may be wanted next can be fetched before it is. The browser's
 * own word is only taken where the page has none: in a new profile Chrome says
 * 1.5 on any line.
 */
export const isRoomToSpare = (
  megabits: number | null,
  { saveData = false, downlink = Infinity }: NetworkInformation = {},
): boolean => !saveData && (megabits ?? downlink) >= FAST_MEGABITS;

/** The same of this visit, by how its first files came. */
export const hasRoomToSpare = (): boolean =>
  isRoomToSpare(
    measureMegabits(
      performance.getEntriesByType("resource") as PerformanceResourceTiming[],
    ),
    (navigator as { connection?: NetworkInformation }).connection,
  );
