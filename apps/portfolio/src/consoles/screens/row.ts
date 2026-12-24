import type { Painter } from "../Painter";
import { layout } from "../theme";

export type Row = {
  id: string;
  title: string;
  /** Under the title */
  note?: string;
  /** On the right, a state or a language */
  aside?: string;
  activate: () => void;
};

export const ROW_HEIGHT = 96;

/** One line of a list: its number, its name, its state and a chevron. */
export const paintRow = (
  painter: Painter,
  row: Row,
  index: number,
  y: number,
): void => {
  const { margin } = layout;
  const right = painter.width - margin;
  const isActive = painter.isActive(row.id);
  const middle = y + ROW_HEIGHT / 2;
  const titleY = row.note === undefined ? middle : middle - 14;

  if (isActive) {
    painter.fillBox(
      { x: 24, y, width: painter.width - 48, height: ROW_HEIGHT },
      "faint",
    );
  }

  painter.text(String(index + 1).padStart(2, "0"), margin, titleY, {
    size: 15,
    shade: "dim",
    isMono: true,
  });
  painter.text(row.title, margin + 56, titleY, {
    size: 27,
    shade: isActive ? "bright" : "body",
    tracking: 1,
  });
  if (row.note !== undefined) {
    const x = margin + 56;

    painter.shortText(
      row.note,
      { x, y: middle + 19, width: right - 34 - x },
      { size: 16, shade: "dim" },
    );
  }
  if (row.aside !== undefined) {
    painter.text(row.aside.toUpperCase(), right - 34, titleY, {
      size: 14,
      shade: "dim",
      tracking: 2,
      align: "right",
    });
  }

  painter.stroke(
    [right - 8, titleY - 8, right, titleY, right - 8, titleY + 8],
    isActive ? "bright" : "dim",
    2,
  );
  painter.stroke([margin, y + ROW_HEIGHT, right, y + ROW_HEIGHT], "line");
  painter.press(
    row.id,
    { x: 0, y, width: painter.width, height: ROW_HEIGHT },
    row.activate,
  );
};

/** Lists rows down from `y`. Returns how tall they are. */
export const paintRows = (
  painter: Painter,
  rows: readonly Row[],
  y: number,
): number => {
  for (const [index, row] of rows.entries()) {
    paintRow(painter, row, index, y + index * ROW_HEIGHT);
  }

  return rows.length * ROW_HEIGHT;
};

/** Opens a page of another site, leaving this one as it is. */
export const openLink = (url: string): void => {
  window.open(url, "_blank", "noopener");
};
