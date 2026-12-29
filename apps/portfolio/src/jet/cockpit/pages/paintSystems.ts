import type { Painter } from "@/consoles";
import type { Box } from "../tile";
import { isMissing, type SystemRow, wordOf } from "../systemStates";

const ROW_HEIGHT = 17;
const COLUMN_GAP = 12;
/** Round the word of what is off, which stands out by it. */
const MARK = { height: 13, padding: 3, letter: 6.7 } as const;

const paintRow = (
  painter: Painter,
  row: SystemRow,
  { x, y, width }: Pick<Box, "x" | "y" | "width">,
): void => {
  const word = wordOf(row);
  const isLit = isMissing(row);
  const right = x + width - MARK.padding;

  if (isLit) {
    const length = word.length * MARK.letter + MARK.padding * 2;

    painter.fillBox(
      {
        x: x + width - length,
        y: y - MARK.height / 2,
        width: length,
        height: MARK.height,
      },
      "bright",
    );
  }
  painter.text(row.name, x, y, {
    size: 11,
    isMono: true,
    shade: isLit ? "bright" : "dim",
  });
  painter.text(word, right, y, {
    size: 11,
    isMono: true,
    align: "right",
    shade: isLit ? "screen" : row.state === "on" ? "body" : "dim",
  });
};

/** Each system with whether it is on, in two columns. */
export const paintSystems = (
  painter: Painter,
  rows: readonly SystemRow[],
  { x, y, width }: Pick<Box, "x" | "y" | "width">,
): void => {
  const columnWidth = (width - COLUMN_GAP) / 2;

  for (const [index, row] of rows.entries()) {
    paintRow(painter, row, {
      x: x + (index % 2) * (columnWidth + COLUMN_GAP),
      y: y + Math.floor(index / 2) * ROW_HEIGHT,
      width: columnWidth,
    });
  }
};
