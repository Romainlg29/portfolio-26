import type { Box } from "../Scope";

/** What something was drawn to: a line down the picture, and one across it. */
export type Guides = { x: number | null; y: number | null };

type Range = readonly [from: number, to: number];
type Snap = { by: number; line: number | null };

const NONE: Snap = { by: 0, line: null };

const linesOf = ([from, to]: Range): readonly number[] => [
  from,
  (from + to) / 2,
  to,
];

/** The nearest line for an edge, or the middle, of something to go to. */
const snapTo = (own: Range, lines: readonly number[], most: number): Snap => {
  let nearest = NONE;
  let least = most;

  for (const at of linesOf(own)) {
    for (const line of lines) {
      const away = Math.abs(line - at);

      if (away >= least) continue;

      least = away;
      nearest = { by: line - at, line };
    }
  }

  return nearest;
};

/**
 * Lines something up with the middle of the picture and with what else is on it,
 * once it is that near.
 * @param others What else there is
 * @param middle Of the picture
 * @param most How near counts, in pixels
 * @returns How far it is to go, and what it is in line with then
 */
export const snapBox = (
  box: Box,
  others: readonly Box[],
  middle: { x: number; y: number },
  most: number,
): { right: number; down: number; guides: Guides } => {
  const across = snapTo(
    [box.left, box.right],
    [middle.x, ...others.flatMap(({ left, right }) => linesOf([left, right]))],
    most,
  );
  const along = snapTo(
    [box.top, box.bottom],
    [middle.y, ...others.flatMap(({ top, bottom }) => linesOf([top, bottom]))],
    most,
  );

  return {
    right: across.by,
    down: along.by,
    guides: { x: across.line, y: along.line },
  };
};
