import type { Painter } from "@/consoles";
import { askGroups, CANCEL, peopleKeys } from "@/deck/askGroups";
import type { Board, BoardKey } from "@/deck/board";
import { OPEN_PAGE, pressBoard, useDeck, waitsForServer } from "@/deck/useDeck";
import { useBattle } from "@/dogfight/menu/useBattle";
import type { Page } from "../tile";
import { boardTiles, paintWords } from "./board";
import { HANGAR_ROOM } from "./boardLayout";

/** Codes, flights and controls are the dogfight's own to show. */
const MORE: BoardKey = {
  id: OPEN_PAGE,
  name: "More",
  spoken: "More of the dogfight: join by a code, flights, controls",
};

/** What can be asked for before the dogfight's page is there to say more. */
const firstBoard = (): Board => {
  const { battle } = useBattle.getState();
  const deck = useDeck.getState();
  const isWaiting = waitsForServer(deck);

  return {
    title: "Dogfight",
    tabs: [],
    lines: [
      isWaiting
        ? "Calling the server: your fight is asked for once it answers."
        : "One jet against another, with what you hung on yours.",
    ],
    alert: null,
    entries: [],
    groups: askGroups({
      battle,
      people: isWaiting
        ? [{ id: CANCEL, name: "Cancel", spoken: "Stop looking" }]
        : [...peopleKeys(battle), ...(deck.isLoaded ? [] : [MORE])],
    }),
    listens: null,
    isCompact: false,
    isSideways: false,
    isWorn: false,
  };
};

const readBoard = (): Board => useDeck.getState().status?.board ?? firstBoard();

/** The dogfight's menu, on the screen of the jet in its hangar. */
export const dogfightPage: Page = {
  tiles: () => boardTiles(readBoard(), HANGAR_ROOM, pressBoard),
  paint: (painter: Painter) => paintWords(painter, readBoard(), HANGAR_ROOM),
};
