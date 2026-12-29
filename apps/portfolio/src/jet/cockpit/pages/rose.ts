import type { Point } from "../../sensors";

/** Where the warning receiver's picture is, and how large. */
export type Rose = { center: Point; radius: number };

/** The warning receiver's picture: all round the jet, its nose up. */
export const SCOPE: Rose = { center: { x: 178, y: 120 }, radius: 72 };
/** What is nearest the middle, and farthest from it, of its radius. */
export const INNER = 0.3;
export const OUTER = 0.82;

export const around = (
  bearingDegrees: number,
  reach: number,
  center: Point = SCOPE.center,
): Point => {
  const angle = (bearingDegrees * Math.PI) / 180;

  return {
    x: center.x + Math.sin(angle) * reach,
    y: center.y - Math.cos(angle) * reach,
  };
};
