/** What a place that slides does, by a drag along it or by the arrow keys. */
export type Slide = {
  /** Its track, from its least to its most, in the console's units */
  from: number;
  to: number;
  /** Goes to a share of the track, 0 to 1 */
  moveTo: (share: number) => void;
  /** Goes a little one way */
  step: (direction: 1 | -1) => void;
};

/** A place on a console that can be pressed, in the console's own units. */
export type Region = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** The part of its height that shows: a row can be cut by the page's edge */
  shownFrom: number;
  shownTo: number;
  /** @param at Where it was pressed, for one that is more than a button */
  activate: (at?: { x: number; y: number }) => void;
  /** For one that slides rather than being pressed */
  slide?: Slide;
  /** For a picture that a drag moves, by so many units each way */
  pan?: (across: number, down: number) => void;
};

/** Every console is this many units wide; its height follows its screen. */
export const CONSOLE_WIDTH = 720;

/**
 * The region at a point of the screen's mesh.
 * @param regions The regions, the last drawn on top
 * @param across The mesh's first coordinate, 0 at the left
 * @param down The second, 0 at the top, as glTF has it
 * @param height The console's height, in units
 */
export const regionAt = (
  regions: readonly Region[],
  across: number,
  down: number,
  height: number,
): Region | null => {
  const x = across * CONSOLE_WIDTH;
  const y = down * height;

  for (let i = regions.length - 1; i >= 0; i -= 1) {
    const region = regions[i]!;

    if (
      x >= region.x &&
      x < region.x + region.width &&
      y >= region.shownFrom &&
      y < region.shownTo
    ) {
      return region;
    }
  }

  return null;
};

/** How far along a slide's track a point of the mesh is, 0 to 1. */
export const shareAlong = ({ from, to }: Slide, across: number): number =>
  Math.min(Math.max((across * CONSOLE_WIDTH - from) / (to - from), 0), 1);

/** The region `step` places after one, going round; the first when none is. */
export const nextRegion = (
  regions: readonly Region[],
  id: string | null,
  step: 1 | -1,
): Region | null => {
  if (regions.length === 0) return null;

  const index = regions.findIndex((region) => region.id === id);

  if (index === -1) return regions.at(step === 1 ? 0 : -1)!;

  return regions[(index + step + regions.length) % regions.length]!;
};
