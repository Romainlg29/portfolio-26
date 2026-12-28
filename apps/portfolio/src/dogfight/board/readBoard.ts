import type { Board, BoardKey } from "@/deck/board";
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
import { readAbout } from "./pages/about";
import { readDebrief } from "./pages/debrief";
import { readFight } from "./pages/fight";
import { readFlights } from "./pages/flights";
import { readJoin } from "./pages/join";
import { readKeys } from "./pages/keys";
import { readPause } from "./pages/pause";
import { readPilots } from "./pages/pilots";
import { readSetup } from "./pages/setup";
import { type BoardPage, openPage, useBoard } from "./useBoard";

const PAGES: Readonly<Record<BoardPage, ReadPage>> = {
  fight: readFight,
  join: readJoin,
  flights: readFlights,
  pilots: readPilots,
  keys: readKeys,
  setup: readSetup,
  about: readAbout,
  pause: readPause,
};

type Tab = { page: BoardPage; name: string; spoken: string };

const KEYS: Tab = { page: "keys", name: "Keys", spoken: "Controls and keys" };
const SETUP: Tab = {
  page: "setup",
  name: "Setup",
  spoken: "Sound, screen, mouse and notifications",
};

const TABS: Readonly<Record<Stage, readonly Tab[]>> = {
  lobby: [
    { page: "fight", name: "Fight", spoken: "Fights" },
    { page: "flights", name: "Flights", spoken: "Your flights" },
    { page: "pilots", name: "Pilots", spoken: "Best pilots" },
    KEYS,
    SETUP,
    { page: "about", name: "About", spoken: "About the dogfight" },
  ],
  fight: [{ page: "pause", name: "Fight", spoken: "Fight" }, KEYS, SETUP],
  debrief: [],
};

/** The page that is open, or the first one where that one is not to be had. */
const readOpen = (tabs: readonly Tab[]): BoardPage => {
  const { page } = useBoard.getState();

  // It is a part of the first one, and has no tab
  if (page === "join" && useDogfight.getState().stage === "lobby") return page;

  return tabs.some((tab) => tab.page === page) ? page : tabs[0]!.page;
};

/** A flight is shown again from outside, which would make a wearer sick. */
const PAGE_ONLY: ReadonlySet<BoardPage> = new Set(["flights"]);

const readTabs = ({ isWorn }: BoardContext): readonly Tab[] =>
  TABS[useDogfight.getState().stage].filter(
    ({ page }) => !isWorn || !PAGE_ONLY.has(page),
  );

/** What leads out: of the headset, or back to the hangar. */
const readWayOut = ({ isWorn }: BoardContext): readonly LiveKey[] => {
  if (isWorn) {
    const { leave } = useVr.getState();

    return [{ id: "leave-vr", name: "Leave VR", press: leave }];
  }

  // In the hangar's frame there is one round it
  return useDogfight.getState().stage === "lobby" && !isEmbedded
    ? [HANGAR]
    : [];
};

const readTitle = (): string => {
  const { stage, mode } = useDogfight.getState();

  if (stage !== "fight") return "Dogfight";

  return mode === "training" ? "Paused" : "Menu";
};

const HANGAR: LiveKey = {
  id: "hangar",
  name: "Hangar",
  spoken: "Back to the hangar",
  press: () => location.assign("/cockpit"),
};

const tabKey = ({ page, name, spoken }: Tab, open: BoardPage): LiveKey => {
  const isOn = page === open || (page === "fight" && open === "join");

  return {
    id: `tab-${page}`,
    name,
    spoken: isOn ? `${spoken}, shown` : spoken,
    isOn,
    press: () => openPage(page),
  };
};

/** The menu as it is to be now, by where the visitor is. */
export const readBoard = (context: BoardContext): LiveBoard => {
  const tabs = readTabs(context);
  const open = tabs.length > 0 ? readOpen(tabs) : null;
  const page: LivePage =
    open === null ? readDebrief(context) : PAGES[open](context);

  return {
    title: readTitle(),
    lines: [],
    alert: null,
    entries: [],
    listens: null,
    ...page,
    groups: page.groups.filter(({ keys }) => keys.length > 0),
    tabs: [...tabs.map((tab) => tabKey(tab, open!)), ...readWayOut(context)],
    isCompact: context.isCompact,
    isSideways: context.isSideways,
    isWorn: context.isWorn,
  };
};

const wordsOf = ({ press: _press, ...key }: LiveKey): BoardKey => key;

/** The same without its deeds, which no message can carry. */
export const toBoard = (board: LiveBoard): Board => ({
  ...board,
  tabs: board.tabs.map((key) => wordsOf(key)),
  groups: board.groups.map((group) => ({
    ...group,
    keys: group.keys.map((key) => wordsOf(key)),
  })),
});
