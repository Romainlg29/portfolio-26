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
/** The next level in some two seconds, behind the picture: megabits a second. */
const FAST_MEGABITS = 5;
/** Where the browser itself has seen this little, it is not fast. */
const SLOW_DOWNLINK = 4;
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

/** Whether what may be wanted next can be fetched before it is. */
export const isRoomToSpare = (
  megabits: number | null,
  { saveData = false, downlink = Infinity }: NetworkInformation = {},
): boolean =>
  !saveData &&
  downlink >= SLOW_DOWNLINK &&
  (megabits === null || megabits >= FAST_MEGABITS);

/** The same of this visit, by how its first files came. */
export const hasRoomToSpare = (): boolean =>
  isRoomToSpare(
    measureMegabits(
      performance.getEntriesByType("resource") as PerformanceResourceTiming[],
    ),
    (navigator as { connection?: NetworkInformation }).connection,
  );
