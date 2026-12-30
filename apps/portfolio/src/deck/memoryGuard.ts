const KEY = "deck";
const KEPT = "kept";
const RAN_OUT = "ran-out";

const read = (): string | null => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** Without a storage nothing is known of the page before, which is no harm. */
const write = (word: string | null): void => {
  try {
    if (word === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, word);
  } catch {}
};

/**
 * Whether this tab went away with the hangar and the fight on one page, and never
 * said goodbye: a phone closes one so that takes too much memory, and opens it
 * again. It holds for the rest of the visit.
 */
export const hasRunOut = (): boolean => {
  const word = read();

  if (word === KEPT) write(RAN_OUT);

  return word !== null;
};

/**
 * Notes that both are on one page, for as long as they are.
 * @returns Takes the note away
 */
export const noteBothKept = (): (() => void) => {
  const listening = new AbortController();
  const { signal } = listening;

  write(KEPT);
  // Any other way out of the page says so
  addEventListener("pagehide", () => write(null), { signal });
  // Back by the browser's own key, the page may be as it was left
  addEventListener("pageshow", () => write(KEPT), { signal });

  return () => {
    listening.abort();
    write(null);
  };
};
