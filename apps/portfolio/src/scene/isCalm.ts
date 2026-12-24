/** Whether the visitor asked their system for less motion. */
export const isCalm = (): boolean =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;
