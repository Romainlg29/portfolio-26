import type { Paint } from "@/consoles";
import type { Blueprint } from "../blueprint";
import { dogfightPage } from "./pages/dogfight";
import { checklistPage } from "./pages/checklist";
import { flyingStoresPage } from "./pages/flyingStores";
import { lightsPage } from "./pages/lights";
import { isOnWheels } from "../sensors";
import { LABEL } from "./pages/lines";
import { parkedDefencePage } from "./pages/parked/defence";
import { parkedRadarPage } from "./pages/parked/radar";
import { parkedTacticalPage } from "./pages/parked/tactical";
import { defencePage } from "./pages/defence";
import { infraredPage } from "./pages/infrared";
import { masterArmLine } from "./pages/masterArm";
import { overviewPage } from "./pages/overview";
import { radarPage } from "./pages/radar";
import { storesPage } from "./pages/stores";
import { systemsPage } from "./pages/systems";
import { tacticalPage } from "./pages/tactical";
import { type Page, paintTile, type Tile } from "./tile";
import { type PageId, pagesShown, showPage, useCockpit } from "./useCockpit";

type Tab = { name: string; spoken: string };

const TABS: Readonly<Record<PageId, Tab>> = {
  overview: { name: "ALL", spoken: "Overview" },
  systems: { name: "SYS", spoken: "Systems" },
  checklist: { name: "CHECK", spoken: "Checklist" },
  tactical: { name: "TAC", spoken: "Tactical" },
  radar: { name: "RADAR", spoken: "Radar" },
  infrared: { name: "IRST", spoken: "Infrared search and track" },
  defence: { name: "DEF", spoken: "Defence" },
  stores: { name: "STORES", spoken: "Stores" },
  lights: { name: "LIGHTS", spoken: "Lights" },
  dogfight: { name: "FIGHT", spoken: "Dogfight" },
};
const TAB_ROW = { x: 20, width: 680, height: 30, gap: 4 } as const;
export const pageOf = (page: PageId, blueprint: Blueprint | null): Page =>
  ({
    overview: overviewPage(blueprint),
    systems: systemsPage,
    checklist: checklistPage,
    tactical: isOnWheels()
      ? parkedTacticalPage(blueprint)
      : tacticalPage(blueprint),
    radar: isOnWheels() ? parkedRadarPage : radarPage,
    infrared: infraredPage,
    defence: isOnWheels() ? parkedDefencePage : defencePage,
    stores: isOnWheels() ? storesPage : flyingStoresPage,
    lights: lightsPage,
    dogfight: dogfightPage,
  })[page];

const tabTiles = (current: PageId): readonly Tile[] => {
  const pages = pagesShown();
  const width = (TAB_ROW.width + TAB_ROW.gap) / pages.length - TAB_ROW.gap;

  return pages.map((page, index) => ({
    id: `page-${page}`,
    spoken: `${TABS[page].spoken}${page === current ? ", shown" : ""}`,
    box: {
      x: TAB_ROW.x + index * (width + TAB_ROW.gap),
      y: 8,
      width,
      height: TAB_ROW.height,
    },
    text: TABS[page].name,
    value: null,
    isOn: page === current,
    activate: () => showPage(page),
  }));
};

/** Everything on the wide screen that can be pressed, as it is now. */
export const wideScreenTiles = (
  blueprint: Blueprint | null,
): readonly Tile[] => {
  const { page } = useCockpit.getState();

  return [
    ...tabTiles(page),
    ...pageOf(page, blueprint).tiles(),
    // The stores' page has it large
    ...(page === "stores" ? [] : [masterArmLine()]),
  ];
};

/** The cockpit's wide screen, read from what is set when it is drawn. */
export const paintWideScreen =
  (blueprint: Blueprint | null): Paint =>
  (painter) => {
    const { page, message } = useCockpit.getState();

    pageOf(page, blueprint).paint(painter);
    for (const tile of wideScreenTiles(blueprint)) paintTile(painter, tile);
    painter.text(message.toUpperCase(), 360, 211, {
      ...LABEL,
      size: 10,
      align: "center",
    });

    return 0;
  };
