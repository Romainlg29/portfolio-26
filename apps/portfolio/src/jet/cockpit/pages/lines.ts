import type { Painter } from "@/consoles";

/** Where a page's body is, under the tabs, in the screen's units. */
export const BODY_TOP = 48;

export type Column = {
  x: number;
  width: number;
  /** From one line to the next, when they are not the usual 16 */
  spacing?: number;
};

export const LABEL = {
  size: 11,
  shade: "dim",
  isMono: true,
  tracking: 1,
} as const;
export const VALUE = { size: 12, isMono: true, align: "right" } as const;

/** Writes names on the left and what they are at on the right. */
export const paintLines = (
  painter: Painter,
  { x, width, spacing = 16 }: Column,
  lines: readonly (readonly [string, string])[],
  top: number,
): void => {
  for (const [index, [label, value]] of lines.entries()) {
    const y = top + index * spacing;

    painter.text(label.toUpperCase(), x, y, LABEL);
    painter.text(value.toUpperCase(), x + width, y, VALUE);
  }
};

const GAUGE_MARKS = 10;

/** Draws a bar with its name and value over it. */
export const paintGauge = (
  painter: Painter,
  { x, width }: Column,
  y: number,
  { label, value, share }: { label: string; value: string; share: number },
): void => {
  const bar = { x, y: y + 8, width, height: 6 };

  painter.text(label, x, y, LABEL);
  painter.text(value, x + width, y, VALUE);
  painter.fillBox({ ...bar, width: width * share }, "body");
  painter.outline(bar, "dim");
  for (let mark = 1; mark < GAUGE_MARKS; mark += 1) {
    const across = x + (width * mark) / GAUGE_MARKS;

    painter.stroke([across, bar.y, across, bar.y + bar.height], "line");
  }
};
