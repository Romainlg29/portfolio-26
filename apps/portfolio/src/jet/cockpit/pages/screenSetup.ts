import {
  FIRST_SETUP,
  FLYING_PAGES,
  nextMapRange,
  nextSmallPage,
  resetSetup,
  togglePage,
  useScreenSetup,
} from "../screenSetup";
import { TABS } from "../tabs";
import type { Page, Tile } from "../tile";
import type { PageId, SmallPageId } from "../useCockpit";
import { BODY_TOP, LABEL } from "./lines";

const PAGE_TILE = { width: 108, height: 46, gap: 6.4 } as const;
const PAGES_TOP = BODY_TOP + 16;
const CHOICE = { width: 222, height: 46, gap: 7 } as const;
const CHOICES_TOP = PAGES_TOP + 78;

const SMALL_NAMES: Readonly<Partial<Record<SmallPageId, string>>> = {
  horizon: "HORIZON",
  weapons: "WEAPONS",
  systems: "SYSTEMS",
};

const pageTile = (page: PageId, index: number): Tile => {
  const place = useScreenSetup.getState().pages.indexOf(page) + 1;

  return {
    id: `setup-${page}`,
    spoken: `${TABS[page].spoken}, ${place > 0 ? `tab ${place} in a fight` : "off in a fight"}`,
    box: {
      x: 20 + index * (PAGE_TILE.width + PAGE_TILE.gap),
      y: PAGES_TOP,
      width: PAGE_TILE.width,
      height: PAGE_TILE.height,
    },
    text: TABS[page].name,
    value: place > 0 ? `${place}` : "OFF",
    isOn: place > 0,
    textSize: 14,
    activate: () => togglePage(page),
  };
};

const choiceTile = (
  index: number,
  tile: Pick<Tile, "id" | "spoken" | "text" | "value" | "activate">,
): Tile => ({
  ...tile,
  box: {
    x: 20 + index * (CHOICE.width + CHOICE.gap),
    y: CHOICES_TOP,
    width: CHOICE.width,
    height: CHOICE.height,
  },
  isOn: false,
  textSize: 14,
});

const isAsBuilt = (): boolean =>
  JSON.stringify(useScreenSetup.getState()) === JSON.stringify(FIRST_SETUP);

/** How the screens are to be in a fight, set while there is time to. */
export const screenSetupPage: Page = {
  tiles: () => {
    const { smallPage, mapRangeMeters } = useScreenSetup.getState();
    const small = SMALL_NAMES[smallPage]!;

    return [
      ...FLYING_PAGES.map((page, index) => pageTile(page, index)),
      choiceTile(0, {
        id: "setup-small",
        spoken: `Small screen opens on ${small.toLowerCase()}`,
        text: "SMALL SCREEN",
        value: small,
        activate: nextSmallPage,
      }),
      choiceTile(1, {
        id: "setup-range",
        spoken: `Map range ${mapRangeMeters} metres`,
        text: "MAP RANGE",
        value: `${mapRangeMeters}`,
        activate: nextMapRange,
      }),
      choiceTile(2, {
        id: "setup-reset",
        spoken: "Screens as built",
        text: "AS BUILT",
        value: isAsBuilt() ? "SET" : "RESET",
        activate: resetSetup,
      }),
    ];
  },
  paint: (painter) => {
    painter.text(
      "TABS IN A FIGHT: THE FIRST ONE OPENS",
      20,
      BODY_TOP + 4,
      LABEL,
    );
    painter.text("WHAT ELSE IT STARTS WITH", 20, CHOICES_TOP - 12, LABEL);
  },
};
