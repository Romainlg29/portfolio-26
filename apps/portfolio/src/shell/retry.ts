const KEY = "hangar-retried";
/** A hangar that was seen for so long did not break as it opened. */
const WORKED_MILLISECONDS = 20_000;

let shownAt: number | null = null;

/** Says that the hangar is seen, for a later failure not to be its second. */
export const noteShown = (): void => {
  shownAt ??= performance.now();
};

const hasWorked = (): boolean =>
  shownAt !== null && performance.now() - shownAt > WORKED_MILLISECONDS;

/**
 * Whether a hangar that broke is to be opened again. Most of what breaks one is
 * over by then, as a graphics card that a headset took back as it slept. Twice
 * in a row is never: that would go on for ever.
 */
export const mayRetry = (): boolean => {
  try {
    if (sessionStorage.getItem(KEY) !== null && !hasWorked()) return false;

    sessionStorage.setItem(KEY, "");

    return true;
  } catch {
    return false;
  }
};
