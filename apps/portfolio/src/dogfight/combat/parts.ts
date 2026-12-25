/** What can break on a jet, in the order that the server tells of them. */
export const PARTS = [
  "leftWing",
  "rightWing",
  "leftEngine",
  "rightEngine",
  "nose",
] as const;

export const ENGINES = ["leftEngine", "rightEngine"] as const;

export type Part = (typeof PARTS)[number];

/** How whole each part is, from 1 to 0, in the order of `PARTS`. */
export type Airframe = readonly [number, number, number, number, number];

export const WHOLE: Airframe = [1, 1, 1, 1, 1];

export const wholenessOf = (airframe: Airframe, part: Part): number =>
  airframe[PARTS.indexOf(part)]!;

/** Whether it broke off, or stopped for good. */
export const isLost = (airframe: Airframe, part: Part): boolean =>
  wholenessOf(airframe, part) <= 0;
