/** Part of the window, in CSS pixels. */
export type Area = { left: number; top: number; right: number; bottom: number };

/** A point of the jet to be named, in the window. */
export type Anchor = { id: string; x: number; y: number };

export type LabelSize = { width: number; height: number };

/** Where a label goes, by its corner. */
export type LabelPlace = { id: string; left: number; top: number };

const GAP = 6;
/** How far off a label stays from the points that are named. */
const CLEAR = 9;
/** How finely a free place is looked for. */
const STEP = 4;

const isInside = ({ x, y }: Anchor, area: Area): boolean =>
  x > area.left && x < area.right && y > area.top && y < area.bottom;

/** The heights a label can be at in a column without hiding a named point. */
const openTops = (
  anchors: readonly Anchor[],
  left: number,
  area: Area,
  { width, height }: LabelSize,
): number[] => {
  const inColumn = anchors.filter(
    ({ x }) => x > left - CLEAR && x < left + width + CLEAR,
  );
  const tops: number[] = [];

  for (let top = area.top; top <= area.bottom - height; top += STEP) {
    const isOpen = inColumn.every(
      ({ y }) => y < top - CLEAR || y > top + height + CLEAR,
    );

    if (isOpen) tops.push(top);
  }

  return tops;
};

const nearestTo = (tops: readonly number[], wanted: number): number | null => {
  let nearest: number | null = null;

  for (const top of tops) {
    if (
      nearest === null ||
      Math.abs(top - wanted) < Math.abs(nearest - wanted)
    ) {
      nearest = top;
    }
  }

  return nearest;
};

/** Gives each label of a column a height, from the first anchor to the last. */
const stack = (
  column: readonly Anchor[],
  open: readonly number[],
  { height }: LabelSize,
): number[] => {
  const taken: number[] = [];

  for (const { y } of column) {
    const free = open.filter((top) =>
      taken.every((other) => Math.abs(other - top) >= height + GAP),
    );
    const top = nearestTo(free, y - height / 2);

    if (top !== null) taken.push(top);
  }

  // All are as high: taken in order, their lines cross less
  return taken.toSorted((first, second) => first - second);
};

/**
 * Places the labels of what can be seen down both sides of an area, half on
 * each. None lies over another nor hides a named point, and those there is no
 * room for are left out.
 */
export const placeLabels = (
  anchors: readonly Anchor[],
  area: Area,
  size: LabelSize,
): LabelPlace[] => {
  const seen = anchors
    .filter((anchor) => isInside(anchor, area))
    .toSorted((first, second) => first.x - second.x);
  const half = Math.ceil(seen.length / 2);
  const sides = [
    { left: area.left, anchors: seen.slice(0, half) },
    { left: area.right - size.width, anchors: seen.slice(half) },
  ];

  return sides.flatMap(({ left, anchors: column }) => {
    const byHeight = column.toSorted((first, second) => first.y - second.y);
    const tops = stack(byHeight, openTops(seen, left, area, size), size);

    return tops.map((top, index) => ({
      id: byHeight[index]!.id,
      left,
      top,
    }));
  });
};
