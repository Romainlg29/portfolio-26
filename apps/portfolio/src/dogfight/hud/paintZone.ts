import type { LaunchZone } from "./launchZone";
import { columnEdge } from "./layout";
import type { Scope } from "./Scope";

const KNOTS = 1.943_84;
export const ZONE_PIXELS = 84;

/** A closing speed, with its sign also where it is a plus. */
export const signed = (value: number): string =>
  `${value >= 0 ? "+" : "−"}${Math.abs(Math.round(value))}`;

/** From how near to how far the missile can be launched, and the target there. */
export const paintZone = (
  scope: Scope,
  zone: LaunchZone,
  closing: number | null,
): void => {
  const { scale, middleX } = scope;
  const x = middleX + columnEdge(scope) - 96 * scale;
  const under = scope.floorUnder(x - 20, x + 20) - 8 * scale;
  const foot = Math.min(
    scope.rowY(1) - 7 * scale + ZONE_PIXELS * scale,
    scope.isOverThumbs ? scope.boxY - 24 * scale : under,
  );
  const yOf = (share: number): number => foot - share * ZONE_PIXELS * scale;
  const y = yOf(zone.target);
  const wide = 7 * scale;

  scope.strokes([[x, foot, x, yOf(1)]], "dim", 1.2);
  scope.line(
    [
      x + wide,
      yOf(zone.most),
      x,
      yOf(zone.most),
      x,
      yOf(zone.least),
      x + wide,
      yOf(zone.least),
    ],
    "green",
    2.4,
  );
  scope.line(
    [
      x - 9 * scale,
      y - 5 * scale,
      x - 2 * scale,
      y,
      x - 9 * scale,
      y + 5 * scale,
    ],
    "green",
    2,
  );
  if (closing === null) return;

  scope.text(
    signed(closing * KNOTS),
    { x: x - 13 * scale, y: y + 1 },
    { size: 11, align: "right" },
  );
};
