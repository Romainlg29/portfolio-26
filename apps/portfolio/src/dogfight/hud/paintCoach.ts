import { type Coach, TIP_SECONDS } from "../school/coach/Coach";
import type { Tip } from "../school/coach/tips";
import { nameControls, readDevice } from "../school/controlNames";
import { breakWords, lettersAcross } from "./breakWords";
import { tapeY } from "./layout";
import type { Scope } from "./Scope";

const HOW_SIZE = 12;
const MOST_LETTERS = 64;
const FADES_SECONDS = 0.4;

/** What the coach says of a fight, small and under the heading, and soon gone. */
export const paintCoach = (
  scope: Scope,
  {
    tip,
    secondsLeft,
  }: Pick<Coach, "secondsLeft"> & {
    tip: Pick<Tip, "cue" | "how"> | null;
  },
  isCalm: boolean,
): void => {
  if (!tip) return;

  scope.placed("hints", () => paintTip(scope, tip, secondsLeft, isCalm));
};

const paintTip = (
  scope: Scope,
  tip: Pick<Tip, "cue" | "how">,
  secondsLeft: number,
  isCalm: boolean,
): void => {
  const { middleX, scale } = scope;
  const top = tapeY(scope) + 52 * scale;
  const arrived = isCalm ? 1 : (TIP_SECONDS - secondsLeft) / FADES_SECONDS;
  const letters = Math.min(lettersAcross(scope, HOW_SIZE), MOST_LETTERS);
  const lines = breakWords(nameControls(tip.how, readDevice()), letters);

  scope.faded(Math.min(secondsLeft / FADES_SECONDS, arrived, 1), () => {
    scope.text(
      tip.cue,
      { x: middleX, y: top },
      { size: 15, ink: "bright", align: "center" },
    );
    for (const [index, line] of lines.entries()) {
      scope.text(
        line,
        { x: middleX, y: top + (19 + index * 16) * scale },
        { size: HOW_SIZE, align: "center" },
      );
    }
  });
};
