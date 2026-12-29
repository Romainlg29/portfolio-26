import type { Board, BoardKey } from "@/deck/board";
import {
  KEYS_TAB,
  LOBBY_TABS,
  type LobbyTab,
  SETUP_TAB,
  tabKeyOf,
} from "@/deck/fightSteps";
import { type Stage, useDogfight } from "../combat/useDogfight";
import { isEmbedded } from "../embed/useEmbed";
import { useVr } from "../vr/useVr";
import type {
  BoardContext,
  LiveBoard,
  LiveKey,
  LivePage,
  ReadPage,
} from "./liveBoard";
import { readCredits } from "./pages/credits";
import { readDailyPage } from "./pages/daily";
import { readDebrief } from "./pages/debrief";
import { readFight } from "./pages/fight";
import { readFlights } from "./pages/flights";
import { readJoin } from "./pages/join";
import { readKeys } from "./pages/keys";
import { readPause } from "./pages/pause";
import { readPilots } from "./pages/pilots";
import { readOpenRoom, readRooms } from "./pages/rooms";
import { readSetup } from "./pages/setup";
import { type BoardPage, openPage, useBoard } from "./useBoard";

const PAGES: Readonly<Record<BoardPage, ReadPage>> = {
  fight: readFight,
  daily: readDailyPage,
  join: readJoin,
  rooms: readRooms,
  openRoom: readOpenRoom,
  flights: readFlights,
  pilots: readPilots,
  keys: readKeys,
  setup: readSetup,
  credits: readCredits,
  pause: readPause,
};

const TABS: Readonly<Record<Stage, readonly LobbyTab[]>> = {
  lobby: LOBBY_TABS,
  fight: [KEYS_TAB, SETUP_TAB],
  debrief: [],
};

/** A flight is shown again from outside, which would make a wearer sick. */
const PAGE_ONLY: ReadonlySet<BoardPage> = new Set(["flights"]);

/** Parts of the way to a fight and of the set-up, which lead to them. */
const TABLESS: ReadonlySet<BoardPage> = new Set([
  "daily",
  "join",
  "rooms",
  "openRoom",
  "credits",
]);

const readTabs = ({ isWorn }: BoardContext): readonly LobbyTab[] =>
  TABS[useDogfight.getState().stage].filter(
    ({ page }) => !isWorn || !PAGE_ONLY.has(page),
  );

const hangarKey = ({ dogfight }: BoardContext): LiveKey => ({
  id: "hangar",
  name: "Hangar",
  spoken: "Back to the hangar",
  press: () => dogfight.boot.leave(() => location.assign("/cockpit"), true),
});

const BACK: LiveKey = {
  id: "back",
  name: "Back",
  press: () => openPage("fight"),
};

const leaveVrKey = (): LiveKey => ({
  id: "leave-vr",
  name: "Leave VR",
  press: useVr.getState().leave,
});

/** The page that is open, or null for the first one there is now. */
const readOpen = (tabs: readonly LobbyTab[]): BoardPage | null => {
  const { page } = useBoard.getState();

  if (TABLESS.has(page) && useDogfight.getState().stage === "lobby") {
    return page;
  }

  return tabs.some((tab) => tab.page === page) ? page : null;
};

const readFirst = (context: BoardContext): LivePage =>
  ({ lobby: readFight, fight: readPause, debrief: readDebrief })[
    useDogfight.getState().stage
  ](context);

/** What leads out of the whole menu, from its first page. */
const readWayOut = (context: BoardContext): LiveKey | null => {
  if (useDogfight.getState().stage !== "lobby") return null;
  if (context.isWorn) return leaveVrKey();

  // In the hangar's frame it is the hangar that has one
  return isEmbedded ? null : hangarKey(context);
};

/** Small, and only under a first page: another one leads back to that. */
const readTabKeys = (
  context: BoardContext,
  tabs: readonly LobbyTab[],
): readonly LiveKey[] => [
  ...tabs.map((tab) => ({
    ...tabKeyOf(tab),
    press: () => openPage(tab.page),
  })),
  // The lobby has it at its top
  ...(context.isWorn && useDogfight.getState().stage !== "lobby"
    ? [leaveVrKey()]
    : []),
];

const readTitle = (): string => {
  const { stage, mode } = useDogfight.getState();

  if (stage !== "fight") return "Dogfight";

  return mode === "training" ? "Paused" : "Menu";
};

/** The menu as it is to be now, by where the visitor is. */
export const readBoard = (context: BoardContext): LiveBoard => {
  const tabs = readTabs(context);
  const open = readOpen(tabs);
  const page = open === null ? readFirst(context) : PAGES[open](context);
  const isDeep = open !== null || (page.back ?? null) !== null;

  return {
    title: readTitle(),
    lines: [],
    alert: null,
    entries: [],
    pilots: [],
    listens: null,
    progress: null,
    hero: null,
    ...page,
    back: page.back ?? (open === null ? readWayOut(context) : BACK),
    groups: page.groups.filter(({ keys }) => keys.length > 0),
    tabs: page.tabs ?? (isDeep ? [] : readTabKeys(context, tabs)),
    isCompact: context.isCompact,
    isSideways: context.isSideways,
    isWorn: context.isWorn,
  };
};

const wordsOf = ({ press: _press, ...key }: LiveKey): BoardKey => key;

/** The same without its deeds, which no message can carry. */
export const toBoard = (board: LiveBoard): Board => ({
  ...board,
  back: board.back && wordsOf(board.back),
  tabs: board.tabs.map((key) => wordsOf(key)),
  groups: board.groups.map((group) => ({
    ...group,
    keys: group.keys.map((key) => wordsOf(key)),
  })),
});
