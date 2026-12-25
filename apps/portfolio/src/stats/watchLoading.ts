import { onProgress } from "@/loading";
import type { Properties } from "./record";
import { record } from "./record";

const timeOf = (mark: string): number | undefined =>
  performance.getEntriesByName(mark, "mark").at(-1)?.startTime;

const seconds = (milliseconds: number): number =>
  Math.round(milliseconds / 10) / 100;

const bytesFetched = (): number => {
  let bytes = 0;

  for (const entry of performance.getEntriesByType("resource")) {
    bytes += (entry as PerformanceResourceTiming).transferSize;
  }

  return bytes;
};

/** Only what is beside the jet, or has a fast network, has a finer one. */
const FINER_JET = /\/jet-[01]\.glb/;

const hasFinerJet = (): boolean =>
  performance
    .getEntriesByType("resource")
    .some(({ name }) => FINER_JET.test(name));

/** How long the first picture took, then the finest jet. */
export const watchLoading = (setup: Properties): (() => void) => {
  const asked = timeOf("hangar-asked") ?? 0;
  const ready = timeOf("hangar-ready") ?? performance.now();

  record("hangar-ready", {
    load_seconds: seconds(ready - asked),
    pixel_ratio: Math.round(devicePixelRatio * 10) / 10,
    window: innerWidth < innerHeight ? "upright" : "sideways",
    ...setup,
  });

  const stop = onProgress(({ isComplete }) => {
    if (!isComplete || !hasFinerJet()) return;

    stop();
    record("detailed-jet-ready", {
      load_seconds: seconds(performance.now() - asked),
      megabytes: Math.round(bytesFetched() / 100_000) / 10,
      ...setup,
    });
  });

  return stop;
};
