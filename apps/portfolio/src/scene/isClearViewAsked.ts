const QUERIES = [
  "(prefers-contrast: more)",
  "(prefers-reduced-transparency: reduce)",
] as const;

/** Asked once: what they match follows the system by itself. */
const askAll = (): readonly MediaQueryList[] =>
  QUERIES.map((query) => matchMedia(query));

let asked: readonly MediaQueryList[] | null = null;

/**
 * Whether the visitor asked their system for more contrast, or for less that is
 * seen through: then nothing is laid over what is to be read. It is known as soon
 * as they do, where the browser tells of it at all.
 * @hot
 */
export const isClearViewAsked = (): boolean => {
  asked ??= askAll();

  return asked[0]!.matches || asked[1]!.matches;
};
