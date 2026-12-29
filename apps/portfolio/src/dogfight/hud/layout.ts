import type { Item } from "@/deck/arrangement";
import type { Box, Scope, Spot } from "./Scope";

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

/** What each takes up at most, from its home and at a scale of 1. */
export const EXTENTS: Readonly<Record<Item, Box>> = {
  speed: { left: -12, right: 90, top: -30, bottom: 125 },
  altitude: { left: -72, right: 12, top: -30, bottom: 14 },
  heading: { left: -190, right: 165, top: -32, bottom: 40 },
  clock: { left: -24, right: 24, top: -50, bottom: -34 },
  weapons: { left: -140, right: 4, top: 18, bottom: 125 },
  cautions: { left: -100, right: 4, top: -114, bottom: -33 },
  damage: { left: 0, right: 60, top: -106, bottom: -34 },
  warnings: { left: -100, right: 100, top: -16, bottom: 16 },
  hints: { left: -250, right: 250, top: 36, bottom: 110 },
};

/** The columns of numbers, and what is over them. */
const COLUMNS: Readonly<Partial<Record<Item, -1 | 1>>> = {
  speed: -1,
  damage: -1,
  altitude: 1,
  weapons: 1,
  cautions: 1,
};

/** Those that are laid out from the heading come nearer to the middle with it. */
export const isUnderHeading = (item: Item): boolean =>
  item === "heading" || item === "clock" || item === "hints";

/** From the windows to what would kill the pilot, under the launch zone. */
const WARNING_PIXELS = 129;

type Place = Pick<Spot, "x" | "y">;

/**
 * The point that an item is drawn from, and grows from.
 * @param boxY The height of the windows of the two columns
 */
export const homeOf = (item: Item, scope: Scope, boxY = scope.boxY): Place => {
  const { middleX, scale } = scope;
  const side = COLUMNS[item];

  if (side !== undefined) {
    return { x: middleX + side * columnEdge(scope), y: boxY };
  }

  return {
    x: middleX,
    y: item === "warnings" ? boxY + WARNING_PIXELS * scale : tapeY(scope),
  };
};

/** What an item takes up round its home, as it is drawn now. */
export const extentOf = (item: Item, scope: Scope): Box => {
  const { isOverThumbs, isCompact, scale, width } = scope;
  const { left, right, top, bottom } = EXTENTS[item];
  // Upright the columns grow the other way
  const isTurned = isOverThumbs && COLUMNS[item] !== undefined;
  const most = isCompact ? width * 0.46 : Infinity;

  return {
    left: Math.max(left * scale, -most),
    right: Math.min(right * scale, most),
    top: (isTurned ? -bottom : top) * scale,
    bottom: (isTurned ? -top : bottom) * scale,
  };
};
