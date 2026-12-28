import type { Board, BoardGroup, BoardKey } from "@/deck/board";
import type { Dogfight } from "../combat/Dogfight";
import type { LayoutMap } from "./keyNames";
import { useBoard } from "./useBoard";

/** A key, and what it does. Without a deed it is one of `pressAsk`. */
export type LiveKey = BoardKey & { press?: () => void };
export type LiveGroup = Omit<BoardGroup, "keys"> & {
  keys: readonly LiveKey[];
};

/** What one page has. All but its keys can be left out. */
export type LivePage = Partial<
  Pick<
    Board,
    "lines" | "alert" | "entries" | "pilots" | "listens" | "progress" | "hero"
  >
> & {
  title?: string;
  /** Where it leads back to, if not to the first page */
  back?: LiveKey | null;
  /** What else it leads to, small, under all of it */
  tabs?: readonly LiveKey[];
  groups: readonly LiveGroup[];
};

export type LiveBoard = Omit<Board, "tabs" | "groups" | "back"> & {
  back: LiveKey | null;
  tabs: readonly LiveKey[];
  groups: readonly LiveGroup[];
};

/** What a page is made for. */
export type BoardContext = {
  dogfight: Dogfight;
  /** For a small screen, which has room for less at once */
  isCompact: boolean;
  /** Whether that small one is held sideways */
  isSideways: boolean;
  /** Whether a headset is worn: there is no keyboard then, and no page */
  isWorn: boolean;
  /** The visitor's own keyboard, if the browser tells of it */
  layout: LayoutMap | null;
};

export type ReadPage = (context: BoardContext) => LivePage;

/** Of a list, the part that is shown, and the keys that lead to the others. */
export const partOf = <Item>(
  items: readonly Item[],
  size: number,
): { shown: readonly Item[]; pager: readonly LiveKey[] } => {
  const count = Math.max(Math.ceil(items.length / size), 1);
  const part = Math.min(useBoard.getState().part, count - 1);
  const turnTo = (next: number) => (): void =>
    useBoard.setState({ part: (next + count) % count });

  return {
    shown: items.slice(part * size, (part + 1) * size),
    pager:
      count === 1
        ? []
        : [
            { id: "earlier", name: "Previous", press: turnTo(part - 1) },
            {
              id: "later",
              name: `Next ${part + 1}/${count}`,
              spoken: `Next, now part ${part + 1} of ${count}`,
              press: turnTo(part + 1),
            },
          ],
  };
};
