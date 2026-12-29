import type { BoardContext, LiveGroup, LiveKey } from "./liveBoard";

/** So many go under each other on an upright phone and still say all they have to. */
const MOST_ROWS = 4;
const MOST_ASIDE = 6;

const columnsOf = (
  count: number,
  { isCompact, isSideways }: BoardContext,
): number => {
  if (isCompact && !isSideways) return count > MOST_ROWS ? 2 : 1;

  return count >= MOST_ASIDE ? 3 : count;
};

/** Cards of one kind: each has a picture, a name, and how it stands. */
export const settingCards = (
  keys: readonly LiveKey[],
  context: BoardContext,
): LiveGroup => ({
  columns: columnsOf(keys.length, context),
  isSmall: true,
  keys,
});
