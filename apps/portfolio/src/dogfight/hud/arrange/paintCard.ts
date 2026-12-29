import type { Box, Scope } from "../Scope";

/** Of the corners of a card, and how far outside them their arcs are. */
const RADIUS = 12;
const AWAY = 5;
const ARC_THICKNESS = 3;
/** Short of a quarter of a circle by this at both ends, in radians. */
const ARC_ENDS = 0.12;

const radiusOf = ({ top, bottom }: Box, scale: number): number =>
  Math.min(RADIUS * scale, (bottom - top) / 2);

/** The dimmed glass that something is on while it is laid out. */
export const paintCard = (
  { context, scale }: Scope,
  box: Box,
  isChosen: boolean,
): void => {
  const { left, top, right, bottom } = box;

  context.beginPath();
  context.roundRect(
    left,
    top,
    right - left,
    bottom - top,
    radiusOf(box, scale),
  );
  context.fillStyle = `rgba(12, 14, 16, ${isChosen ? 0.5 : 0.28})`;
  context.fill();
  context.strokeStyle = `rgba(255, 255, 255, ${isChosen ? 0.6 : 0.2})`;
  context.lineWidth = scale;
  context.stroke();
};

/** An arc outside each corner, to take it by, and make it larger or smaller. */
export const paintCorners = ({ context, scale }: Scope, box: Box): void => {
  const { left, top, right, bottom } = box;
  const inset = radiusOf(box, scale);

  context.strokeStyle = "#ffffff";
  context.lineWidth = ARC_THICKNESS * scale;
  for (const [x, y, quarter] of [
    [right - inset, bottom - inset, 0],
    [left + inset, bottom - inset, 1],
    [left + inset, top + inset, 2],
    [right - inset, top + inset, 3],
  ] as const) {
    const from = (quarter * Math.PI) / 2;

    context.beginPath();
    context.arc(
      x,
      y,
      inset + AWAY * scale,
      from + ARC_ENDS,
      from + Math.PI / 2 - ARC_ENDS,
    );
    context.stroke();
  }
};
