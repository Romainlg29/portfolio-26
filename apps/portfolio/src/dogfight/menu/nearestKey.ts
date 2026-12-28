type Point = { x: number; y: number };
/** The place of a key: its middle, and half its size. */
type KeyPlace = Point & { reach: number };

/**
 * Which key a thumb was meant for that came down between them: the one whose
 * edge is nearest, if it is near at all.
 * @returns Its index, or -1
 */
export const nearestKey = (
  { x, y }: Point,
  keys: readonly KeyPlace[],
  farthestPixels: number,
): number => {
  let nearest = -1;
  let least = farthestPixels;

  for (const [index, key] of keys.entries()) {
    const away = Math.hypot(x - key.x, y - key.y) - key.reach;

    if (away <= least) {
      least = away;
      nearest = index;
    }
  }

  return nearest;
};
