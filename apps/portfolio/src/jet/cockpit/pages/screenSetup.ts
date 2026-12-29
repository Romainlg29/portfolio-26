import type { PictureName } from "@/deck/board";
import {
  type FightKind,
  FLYING_PAGES,
  isAsBuilt,
  nextFight,
  nextScale,
  nextSmallPage,
  nextSplit,
  resetSetup,
  screenSetup,
  togglePage,
  useScreenSetup,
} from "../screenSetup";
import { TABS } from "../tabs";
import type { Page, Tile } from "../tile";
import type { PageId, SmallPageId } from "../useCockpit";
import { cardTile } from "./cardTile";
import { BODY_TOP, LABEL } from "./lines";

const GAP = 6;
const PAGE_CARD = { width: 108.3, height: 72 } as const;
const PAGES_TOP = BODY_TOP + 12;
const CHOICE = { width: 131.2, height: 57 } as const;
const CHOICES_TOP = PAGES_TOP + PAGE_CARD.height + GAP;

const PICTURES: Readonly<Partial<Record<PageId, PictureName>>> = {
  tactical: "map",
  radar: "search",
  defence: "shield",
  stores: "weapons",
  systems: "gauge",
  lights: "bulb",
};

type Small = { name: string; picture: PictureName };

const SMALL_PAGES: Readonly<Partial<Record<SmallPageId, Small>>> = {
  horizon: { name: "Horizon", picture: "horizon" },
  weapons: { name: "Weapons", picture: "weapons" },
  systems: { name: "Systems", picture: "gauge" },
};

const FIGHT_NAMES: Readonly<Record<FightKind, string>> = {
  dogfight: "Dogfight",
  bvr: "BVR",
  guns: "Guns only",
};

const pageTile = (page: PageId, index: number): Tile => {
  const place = screenSetup().pages.indexOf(page) + 1;

  return cardTile({
    id: `setup-${page}`,
    spoken: `${TABS[page].spoken}, ${place > 0 ? `tab ${place} in a fight` : "off in a fight"}`,
    box: {
      x: 20 + index * (PAGE_CARD.width + GAP),
      y: PAGES_TOP,
      ...PAGE_CARD,
    },
    text: place > 0 ? `${place}  ${TABS[page].name}` : TABS[page].name,
    picture: PICTURES[page] ?? "map",
    isOn: place > 0,
    activate: () => togglePage(page),
  });
};

type Choice = Omit<Parameters<typeof cardTile>[0], "box">;

const choices = (): readonly Choice[] => {
  const { smallPage, scaleMeters, panes } = screenSetup();
  const names = panes.map((page) => TABS[page].name).join(", ");
  const spokenPanes = panes.map((page) => TABS[page].spoken.toLowerCase());
  const { fight } = useScreenSetup.getState();
  const kilometers = scaleMeters / 1000;
  const small = SMALL_PAGES[smallPage]!;

  return [
    {
      id: "setup-fight",
      spoken: `Screens of a ${FIGHT_NAMES[fight]} fight`,
      text: FIGHT_NAMES[fight],
      note: "Which fight",
      picture: fight,
      activate: nextFight,
    },
    {
      id: "setup-split",
      spoken: `Wide screen opens on ${panes.length > 0 ? `${spokenPanes.join(", ")} side by side` : "one page"}`,
      text: panes.length > 0 ? names : "One page",
      note: "Split screen",
      picture: "split",
      isOn: panes.length > 0,
      activate: nextSplit,
    },
    {
      id: "setup-small",
      spoken: `Small screen opens on ${small.name.toLowerCase()}`,
      text: small.name,
      note: "Small screen",
      picture: small.picture,
      activate: nextSmallPage,
    },
    {
      id: "setup-range",
      spoken: `Radar and tactical range ${kilometers} kilometres`,
      text: `${kilometers} km`,
      note: "Radar range",
      picture: "search",
      activate: nextScale,
    },
    {
      id: "setup-reset",
      spoken: `Screens as built${isAsBuilt() ? ", as they are" : ""}`,
      text: "As built",
      picture: "reset",
      isOn: isAsBuilt(),
      activate: resetSetup,
    },
  ];
};

/** How the screens are to be in a fight, set while there is time to. */
export const screenSetupPage: Page = {
  tiles: () => [
    ...FLYING_PAGES.map((page, index) => pageTile(page, index)),
    ...choices().map((choice, index) =>
      cardTile({
        ...choice,
        box: {
          x: 20 + index * (CHOICE.width + GAP),
          y: CHOICES_TOP,
          ...CHOICE,
        },
      }),
    ),
  ],
  paint: (painter) =>
    painter.text("TABS IN A FIGHT, IN ORDER", 20, BODY_TOP + 3, {
      ...LABEL,
      size: 10,
    }),
};
