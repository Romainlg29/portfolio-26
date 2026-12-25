export type Properties = Readonly<Record<string, string | number>>;

type Entry = { name: string; properties: Properties };

/** Of each kind: enough for a curious visit, and an end to a stuck switch. */
const MOST_OF_A_KIND = 40;
/** The analytics come after the page: blocked, they never do. */
const RETRY_MILLISECONDS = 1000;
const MOST_RETRIES = 15;

const waiting: Entry[] = [];
const recorded = new Map<string, number>();
let retries = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Sends what waits, or tries again in a while if there is nobody to take it. */
const send = (): void => {
  timer = undefined;

  const { rybbit } = window;

  if (rybbit) {
    for (const { name, properties } of waiting.splice(0)) {
      rybbit.event(name, properties);
    }
  } else if (retries < MOST_RETRIES) {
    retries += 1;
    timer = setTimeout(send, RETRY_MILLISECONDS);
  } else {
    waiting.length = 0;
  }
};

/**
 * Counts something the visitor did, or how the site ran for them. It never
 * takes what they typed, nor anything that tells who they are.
 */
export const record = (name: string, properties: Properties = {}): void => {
  const count = recorded.get(name) ?? 0;

  if (count >= MOST_OF_A_KIND) return;

  recorded.set(name, count + 1);
  waiting.push({ name, properties });
  if (timer === undefined) send();
};
