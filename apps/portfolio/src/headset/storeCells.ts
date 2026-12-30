import type { HardpointId, LoadId } from "@/jet/hardpoints";
import { massWords, nameInRow, rowsAt } from "@/jet/hardpoints/labels";

/** The board's own pixels. */
export const BOARD = { width: 1200, height: 1008 } as const;
const PADDING = 24;
const GAP = 12;
export const HEAD_PIXELS = 120;
const ROW_PIXELS = 132;
/** As high as it is wide: it is round. */
const CLOSE_PIXELS = HEAD_PIXELS - PADDING - GAP;
/** The first of a row names the kind, and has the room for it. */
const FIRST_PIXELS = 620;

/** Something to press on the board, and where it is from its upper left. */
export type Cell = {
  x: number;
  y: number;
  width: number;
  height: number;
  words: string;
  mass: string | null;
  /** What it hangs: null takes off what is there, and "close" changes nothing */
  choice: LoadId | "close" | null;
};

const INNER = BOARD.width - PADDING * 2;
const HEIGHT = ROW_PIXELS - GAP;

/** What can be hung on a hardpoint, laid out as the page's own choice is. */
export const cellsAt = (id: HardpointId): readonly Cell[] => {
  const close: Cell = {
    x: BOARD.width - PADDING - CLOSE_PIXELS,
    y: PADDING,
    width: CLOSE_PIXELS,
    height: CLOSE_PIXELS,
    words: "Close",
    mass: null,
    choice: "close",
  };
  const none: Cell = {
    x: PADDING,
    y: HEAD_PIXELS,
    width: INNER,
    height: HEIGHT,
    words: "Nothing",
    mass: null,
    choice: null,
  };
  const loads = rowsAt(id).flatMap((row, index) => {
    const others = row.length - 1;
    const width = (INNER - FIRST_PIXELS) / Math.max(others, 1) - GAP;

    return row.map((load, column): Cell => ({
      x:
        column === 0
          ? PADDING
          : PADDING + FIRST_PIXELS + GAP + (column - 1) * (width + GAP),
      y: HEAD_PIXELS + (index + 1) * ROW_PIXELS,
      width: column > 0 ? width : others === 0 ? INNER : FIRST_PIXELS,
      height: HEIGHT,
      words: nameInRow(load),
      mass: massWords(load),
      choice: load.id,
    }));
  });

  return [close, none, ...loads];
};

/** How far down the board goes for some cells. */
export const heightOf = (cells: readonly Cell[]): number =>
  Math.max(...cells.map(({ y, height }) => y + height)) + PADDING;

/** What is at a point of the board. */
export const cellAt = <Kind extends Cell>(
  cells: readonly Kind[],
  x: number,
  y: number,
): Kind | null =>
  cells.find(
    (cell) =>
      x >= cell.x &&
      x <= cell.x + cell.width &&
      y >= cell.y &&
      y <= cell.y + cell.height,
  ) ?? null;
