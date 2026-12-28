import type { View } from "../net/messages";
import { cautionsAboard } from "./cautions";
import { isLit } from "./isLit";
import { columnOffset } from "./paintFlight";
import type { Scope } from "./Scope";

/** The visor has room for the gravest: the systems page lists them all. */
const MOST_ROWS = 5;

/** Where the panel goes, and how it behaves. */
export type CautionPlace = {
  /** The first row that is free under the stores */
  firstRow: number;
  /** Whether the visitor asked for less movement: then nothing blinks */
  isCalm: boolean;
};

/** The caution panel of the visitor's own jet, under what it carries. */
export const paintCautions = (
  scope: Scope,
  view: View,
  { firstRow, isCalm }: CautionPlace,
): void => {
  const x = scope.middleX + columnOffset(scope) + 37 * scope.scale;
  const cautions = cautionsAboard(view).slice(0, MOST_ROWS);

  for (const [index, { word, level, isBlinking }] of cautions.entries()) {
    if (isBlinking && !isCalm && !isLit()) continue;

    scope.text(
      word,
      { x, y: scope.rowY(firstRow + index) },
      { ink: level === "warning" ? "threat" : "bright", align: "right" },
    );
  }
};
