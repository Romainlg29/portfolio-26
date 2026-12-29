import type { Condition, JetCondition } from "@/jet/cockpit/seat";
import {
  isHurt,
  JET_PARTS,
  JET_PLAN,
  PLAN,
} from "@/jet/cockpit/pages/pictures/jetPlan";
import { conditionAboard, type HurtJet } from "./conditionOf";
import { isLit } from "./isLit";
import { columnEdge } from "./layout";
import type { Ink } from "./inks";
import type { Scope } from "./Scope";

const PIXELS_A_METER = 4.2;
/** From the window of the speed to the middle of the jet. */
const AWAY_PIXELS = 64;
/** From the edge of the speed's window, for a wing not to stick out. */
const INWARD_PIXELS = 30;
const DASHES = [2.5, 2.5];

/** How strongly each is filled. */
const FILLS: Readonly<Record<Condition, number>> = {
  whole: 0,
  weak: 0.45,
  lost: 0,
  burning: 1,
};

const INKS: Readonly<Record<Condition, Ink>> = {
  whole: "dim",
  weak: "bright",
  lost: "threat",
  burning: "threat",
};

/**
 * A small jet from above, with what is wrong on it: over the speed's window, or
 * under it on a phone held upright. There is none of a jet that is whole.
 * @param isCalm Whether the visitor asked for less movement: nothing blinks
 */
export const paintCondition = (
  scope: Scope,
  view: HurtJet,
  isCalm: boolean,
): void => {
  const condition = conditionAboard(view);

  if (!isHurt(condition)) return;

  scope.placed("damage", () => paintPlan(scope, condition, isCalm));
};

const paintPlan = (
  scope: Scope,
  condition: JetCondition,
  isCalm: boolean,
): void => {
  const { scale } = scope;
  const x = scope.middleX - columnEdge(scope) + INWARD_PIXELS * scale;
  const y = scope.boxY + AWAY_PIXELS * scale * (scope.isOverThumbs ? 1 : -1);

  if (scope.isCovered(x, y)) return;

  for (const part of JET_PARTS) {
    const state = condition[part];

    if (state === "burning" && !isCalm && !isLit()) continue;

    scope.shape(
      JET_PLAN[part].map(([across, along]) => [
        x + across * PIXELS_A_METER * scale,
        y + (along - PLAN.middle) * PIXELS_A_METER * scale,
      ]),
      INKS[state],
      {
        fill: FILLS[state],
        // It is not there any more
        dashes: state === "lost" ? DASHES : [],
      },
    );
  }
};
