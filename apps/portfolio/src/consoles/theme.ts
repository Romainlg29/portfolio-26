/** The consoles' greys, from the agreed look: monochrome, and quiet. */
export const shades = {
  bright: "#f1f3f5",
  body: "#b3b7bc",
  dim: "#74787d",
  line: "#34373a",
  faint: "#17191b",
  screen: "#050607",
  /** The one colour there is: what means harm, on the jet's screens */
  threat: "#ff5230",
} as const;

export type Shade = keyof typeof shades;

/** The contribution grid, from none to the most. */
export const levels = ["faint", "line", "dim", "body", "bright"] as const;

/** The page's margins and its header's rule, in units. */
export const layout = {
  margin: 36,
  headerY: 48,
  ruleY: 78,
  bodyY: 92,
  footer: 52,
} as const;
