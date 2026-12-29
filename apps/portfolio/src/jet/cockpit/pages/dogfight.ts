import type { Painter } from "@/consoles";
import type { Board, BoardKey } from "@/deck/board";
import {
  controllerKeys,
  controllersOf,
  gripLines,
  SHUT_CONTROLLERS,
  useControllers,
} from "@/deck/controllers";
import {
  ACCOUNT_TAB,
  CALLING,
  KEYS_TAB,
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
import { type Step, useStep } from "@/deck/useStep";
import { readWornKeys } from "@/deck/wornKeys";
import { useAccount } from "@/account/useAccount";
import { readWornAccount, useWornAccount } from "@/deck/wornAccount";
import { isWorn } from "@/headset/useHeadset";
import type { Page } from "../tile";
import { boardTiles, paintWords, roomOf } from "./board";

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

/** In a headset there are only those that do not end VR to be read. */
const tabsOn = (step: Step): readonly BoardKey[] => {
  if (step !== "home") return [];

  return (isWorn() ? [ACCOUNT_TAB, KEYS_TAB] : LOBBY_TABS).map((tab) =>
    tabKeyOf(tab),
  );
};

/** What the controllers do, for who wears a headset, or null. */
const controllersBoard = (): Board | null => {
  const { shown } = useControllers.getState();

  if (shown === null || !isWorn()) return null;

  const keys = readWornKeys();

  if (keys) return { ...EMPTY, ...keys };

  return {
    ...EMPTY,
    title: "Controls",
    back: { id: SHUT_CONTROLLERS, name: "Back" },
    lines: gripLines(shown),
    entries: controllersOf(shown),
    tabs: controllerKeys(shown),
  };
};

/** Who one is, for the same, or null. */
const accountBoard = (): Board | null =>
  // The question for the camera may have ended VR
  useWornAccount.getState().isShown &&
  (isWorn() || useAccount.getState().scan !== null)
    ? { ...EMPTY, ...readWornAccount() }
    : null;

/** What can be asked for before the dogfight's page is there to say more. */
const firstBoard = (): Board => {
  const deck = useDeck.getState();

  if (waitsForServer(deck)) return { ...EMPTY, ...CALLING };

  const { step } = useStep.getState();
  const { keys, ...page } = readStep(step);

  return {
    ...EMPTY,
    ...page,
    lines:
      deck.missed === null
        ? (page.lines ?? [])
        : ["One moment: that is being fetched."],
    tabs: tabsOn(step),
    groups: [{ columns: keys.length, keys }],
  };
};

const readBoard = (): Board => {
  const { isLeaving, status } = useDeck.getState();

  // There is no way back from here
  if (isLeaving) return { ...EMPTY, ...LEAVING };

  const board =
    controllersBoard() ?? accountBoard() ?? status?.board ?? firstBoard();

  return { ...board, back: board.back ?? LEAVE, isWorn: isWorn() };
};

/** The dogfight's menu, on the screen of the jet in its hangar. */
export const dogfightPage: Page = {
  hasWholeScreen: true,
  tiles: () => {
    const board = readBoard();

    return boardTiles(board, roomOf(board), pressBoard);
  },
  paint: (painter: Painter) => {
    const board = readBoard();

    paintWords(painter, board, roomOf(board));
  },
};
