import type { MouseEvent } from "react";

/** Leaves the focus where it is, for the space bar to go on playing or wait. */
export const keepFocus = (event: MouseEvent): void => event.preventDefault();
