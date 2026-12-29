import { CANCEL } from "@/deck/fightSteps";
import { wishOn } from "@/deck/stepKeys";
import { pressLook } from "@/deck/useLook";
import { goToStep, stepOn } from "@/deck/useStep";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { askWhenAble, giveUpSearch } from "../embed/askWhenAble";
import { boardContext } from "./boardContext";
import { readBoard } from "./readBoard";
import { openPage } from "./useBoard";

/** The keys that the hangar has too, before there is a word of this page. */
const pressAsk = (dogfight: Dogfight, id: string): void => {
  if (pressLook(id)) return;

  const wish = wishOn(id);

  if (wish) askWhenAble(dogfight, wish);
  if (id === CANCEL) giveUpSearch(dogfight);
};

/** Does what a key of the menu does, if it is still there. */
export const pressKey = (dogfight: Dogfight, id: string): void => {
  const step = stepOn(id);

  // The hangar can be ahead of this page, which then has no such key yet
  if (step !== null) {
    if (useDogfight.getState().stage !== "lobby") return;

    openPage("fight");
    goToStep(step);

    return;
  }

  const { back, tabs, groups } = readBoard(boardContext(dogfight));
  const key = [
    ...(back ? [back] : []),
    ...tabs,
    ...groups.flatMap(({ keys }) => keys),
  ].find((candidate) => candidate.id === id);

  if (key?.press) key.press();
  else if (key) pressAsk(dogfight, id);
};
