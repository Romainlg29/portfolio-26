import type { Painter } from "@/consoles";
import type { Board, BoardKey } from "@/deck/board";
import { openAccount } from "@/deck/useDeck";
import { areEnginesOn } from "../../power";
import { summarize, useLoadout } from "../../hardpoints";
import { TABS } from "../tabs";
import type { Page } from "../tile";
import { type PageId, PAGES, readPage } from "../useCockpit";
import { boardTiles, paintWords } from "./board";
import { FLYING_ROOM } from "./boardLayout";

const PAGE = "page-";
const ACCOUNT: BoardKey = {
  id: "account",
  name: "Account",
  spoken: "Your account",
};

const card = (
  page: PageId,
  key: Omit<BoardKey, "id" | "spoken">,
): BoardKey => ({ id: `${PAGE}${page}`, ...key });

const describeLoad = (): string => {
  const { assignment, arePylonsFitted } = useLoadout.getState();
  const count = Object.values(assignment).filter(
    (load) => load !== undefined,
  ).length;

  return count === 0
    ? "Nothing aboard"
    : `${summarize(assignment, arePylonsFitted).massKilograms} kg aboard`;
};

const readCards = (): readonly BoardKey[] => [
  card("dogfight", {
    name: "Fight",
    note: "People, bots, or alone",
    picture: "dogfight",
  }),
  card("stores", {
    name: "Weapons",
    note: describeLoad(),
    picture: "weapons",
  }),
  card("checklist", {
    name: "Start-up",
    note: areEnginesOn() ? "Engines on" : "Engines off",
    picture: "engine",
  }),
  card("tactical", {
    name: "Sensors",
    note: "Map, radar, infrared",
    picture: "search",
  }),
];

/** The pages that are looked at now and then, small under the cards. */
const SMALL: readonly PageId[] = [
  "engines",
  "overview",
  "systems",
  "lights",
  "setup",
];

const readTabs = (): readonly BoardKey[] => [
  ACCOUNT,
  ...SMALL.map((page) => ({
    id: `${PAGE}${page}`,
    name: page === "setup" ? "Fight screens" : TABS[page].title,
    spoken: TABS[page].spoken,
  })),
];

const readHome = (): Board => {
  const cards = readCards();

  return {
    title: TABS.home.title,
    back: null,
    progress: null,
    hero: null,
    tabs: readTabs(),
    lines: [],
    alert: null,
    entries: [],
    pilots: [],
    groups: [{ columns: cards.length, keys: cards }],
    listens: null,
    isCompact: false,
    isSideways: false,
    isWorn: false,
  };
};

const open = (id: string): void => {
  if (id === ACCOUNT.id) {
    openAccount();

    return;
  }

  const page = PAGES.find((known) => id === `${PAGE}${known}`);

  if (page) readPage(page);
};

/** What there is to do in the parked jet: the first page of its wide screen. */
export const homePage: Page = {
  hasWholeScreen: true,
  tiles: () => boardTiles(readHome(), FLYING_ROOM, open),
  paint: (painter: Painter) => paintWords(painter, readHome(), FLYING_ROOM),
};
