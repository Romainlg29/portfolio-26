import { battleOn, CANCEL, wishOn } from "@/deck/askGroups";
import type { Dogfight } from "../combat/Dogfight";
import { askWhenAble, giveUpSearch } from "../embed/askWhenAble";
import { useBattle } from "../menu/useBattle";
import { boardContext } from "./boardContext";
import { readBoard } from "./readBoard";

/** The keys that the hangar has too, before there is a word of this page. */
const pressAsk = (dogfight: Dogfight, id: string): void => {
  const wish = wishOn(id);
  const battle = battleOn(id);

  if (battle) useBattle.getState().choose(battle);
  if (wish) askWhenAble(dogfight, wish);
  if (id === CANCEL) giveUpSearch(dogfight);
};

/** Does what a key of the menu does, if it is still there. */
export const pressKey = (dogfight: Dogfight, id: string): void => {
  const { tabs, groups } = readBoard(boardContext(dogfight));
  const key = [...tabs, ...groups.flatMap(({ keys }) => keys)].find(
    (candidate) => candidate.id === id,
  );

  if (key?.press) key.press();
  else if (key) pressAsk(dogfight, id);
};
