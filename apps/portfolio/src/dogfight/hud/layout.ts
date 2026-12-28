import type { Scope } from "./Scope";

/** How far from the middle the two columns of numbers stand. */
const columnOffset = ({ width, height, scale }: Scope): number =>
  Math.min(
    width * 0.36,
    290 * scale,
    // Inside the canopy's frame, which is as wide as the picture is high
    height * 0.365 - 37 * scale,
  );

/** The outer edge of each column. */
export const columnEdge = (scope: Scope): number =>
  columnOffset(scope) + 37 * scope.scale;

/** As many rows as a column of numbers can have, for them to be kept in sight. */
export const COLUMN_ROWS = 6;

/**
 * Where the heading's tape is: in the sky over the canopy's frame, and on a
 * phone held upright under the keys at the top.
 */
export const tapeY = ({ scale, isOverThumbs }: Scope): number =>
  (isOverThumbs ? 112 : 62) * scale;
