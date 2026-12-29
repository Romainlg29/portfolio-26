import { cautionsAboard, type WarnedJet } from "./cautions";
import { isLit } from "./isLit";
import { columnEdge } from "./layout";
import type { Scope } from "./Scope";

/** The visor has room for the gravest: the systems page lists them all. */
const MOST_ROWS = 5;

const ROW_PIXELS = 16;

/**
 * The caution panel of the visitor's own jet, on the side of the height's window
 * that its column of numbers leaves free: over it, or under it on a phone held
 * upright.
 * @param isCalm Whether the visitor asked for less movement: nothing blinks
 */
export const paintCautions = (
  scope: Scope,
  view: WarnedJet,
  isCalm: boolean,
): void => scope.placed("cautions", () => paintRows(scope, view, isCalm));

const paintRows = (scope: Scope, view: WarnedJet, isCalm: boolean): void => {
  const x = scope.middleX + columnEdge(scope);
  const [start, step] = scope.isOverThumbs ? [32, 1] : [-42, -1];
  const cautions = cautionsAboard(view).slice(0, MOST_ROWS);

  for (const [index, { word, level, isBlinking }] of cautions.entries()) {
    if (isBlinking && !isCalm && !isLit()) continue;

    scope.text(
      word,
      { x, y: scope.boxY + (start + step * index * ROW_PIXELS) * scope.scale },
      {
        size: 13,
        ink: level === "warning" ? "threat" : "bright",
        align: "right",
      },
    );
  }
};
