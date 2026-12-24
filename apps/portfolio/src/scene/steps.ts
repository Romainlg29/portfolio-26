/** Work cut in steps, a `yield` between two, and what it comes to. */
export type Steps<Result> = Generator<void, Result>;

/** Half a frame at 60 Hz: the other half is for what the page draws. */
const SLICE_MILLISECONDS = 8;

const { scheduler } = globalThis as {
  scheduler?: { yield?: () => Promise<void> };
};

/** Lets the page answer and draw before going on. */
const pause = (): Promise<void> =>
  scheduler?.yield?.() ??
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** Does all of some work at once. */
export const finish = <Result>(steps: Steps<Result>): Result => {
  let step = steps.next();

  while (step.done !== true) step = steps.next();

  return step.value;
};

/** Does some work without ever holding the page for long. */
export const inSlices = async <Result>(
  steps: Steps<Result>,
): Promise<Result> => {
  let from = performance.now();
  let step = steps.next();

  while (step.done !== true) {
    if (performance.now() - from > SLICE_MILLISECONDS) {
      await pause();
      from = performance.now();
    }
    step = steps.next();
  }

  return step.value;
};
