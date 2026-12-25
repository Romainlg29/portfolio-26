import type { OutlineName } from "./outlined";

/** The elements of an outline, which the scene moves and React does not. */
export const pathId = (name: OutlineName): string => `outline-${name}`;
export const labelId = (name: OutlineName): string => `outline-name-${name}`;
