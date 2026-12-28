import type { Painter } from "@/consoles";
import type { Board, BoardKey } from "@/deck/board";
import {
  CALLING,
  LEAVING,
  LOBBY_TABS,
  readStep,
  tabKeyOf,
} from "@/deck/fightSteps";
import {
  LEAVE_MENU,
  pressBoard,
  useDeck,
  waitsForServer,
} from "@/deck/useDeck";
import { useStep } from "@/deck/useStep";
import type { Page } from "../tile";
import { boardTiles, paintWords } from "./board";
import { FLYING_ROOM } from "./boardLayout";

/** The menu has all of the screen, and this leads back to the others. */
const LEAVE: BoardKey = {
  id: LEAVE_MENU,
  name: "Back",
  spoken: "Back to the jet's own pages",
};

const EMPTY = {
  tabs: [],
  back: null,
  hero: null,
  progress: null,
  lines: [],
  alert: null,
  entries: [],
  pilots: [],
  groups: [],
  listens: null,
  isCompact: false,
  isSideways: false,
  isWorn: false,
} satisfies Omit<Board, "title">;

/** What can be asked for before the dogfight's page is there to say more. */
const firstBoard = (): Board => {
  const deck = useDeck.getState();

  if (waitsForServer(deck)) return { ...EMPTY, ...CALLING };

  const { step } = useStep.getState();
  const { keys, ...page } = readStep(step);

  return {
    ...EMPTY,
    ...page,
    lines: deck.missed === null ? [] : ["One moment: that is being fetched."],
    tabs: step === "home" ? LOBBY_TABS.map((tab) => tabKeyOf(tab)) : [],
    groups: [{ columns: keys.length, keys }],
  };
};

const readBoard = (): Board => {
  const { isLeaving, status } = useDeck.getState();

  // There is no way back from here
  if (isLeaving) return { ...EMPTY, ...LEAVING };

  const board = status?.board ?? firstBoard();

  return { ...board, back: board.back ?? LEAVE };
};

/** The dogfight's menu, on the screen of the jet in its hangar. */
export const dogfightPage: Page = {
  hasWholeScreen: true,
  tiles: () => boardTiles(readBoard(), FLYING_ROOM, pressBoard),
  paint: (painter: Painter) => paintWords(painter, readBoard(), FLYING_ROOM),
};
