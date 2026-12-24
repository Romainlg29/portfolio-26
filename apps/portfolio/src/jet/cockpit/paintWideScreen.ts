import type { Paint } from "@/consoles";
import type { Blueprint } from "../blueprint";
import { lightsPage } from "./pages/lights";
import { LABEL } from "./pages/lines";
import { mapPage } from "./pages/map";
import { overviewPage } from "./pages/overview";
import { storesPage } from "./pages/stores";
import { systemsPage } from "./pages/systems";
import { type Page, paintTile, type Tile } from "./tile";
import { type PageId, showPage, useCockpit } from "./useCockpit";

const TABS: readonly { page: PageId; name: string; spoken: string }[] = [
  { page: "overview", name: "ALL", spoken: "Overview" },
  { page: "systems", name: "SYS", spoken: "Systems" },
  { page: "map", name: "MAP", spoken: "Map" },
  { page: "stores", name: "STORES", spoken: "Stores" },
  { page: "lights", name: "LIGHTS", spoken: "Lights" },
];
const TAB = { width: 131, height: 30, gap: 6.25 } as const;

const pageOf = (page: PageId, blueprint: Blueprint | null): Page =>
  ({
    overview: overviewPage(blueprint),
    systems: systemsPage,
    map: mapPage(blueprint),
    stores: storesPage,
    lights: lightsPage,
  })[page];

const tabTiles = (current: PageId): readonly Tile[] =>
  TABS.map(({ page, name, spoken }, index) => ({
    id: `page-${page}`,
    spoken: `${spoken}${page === current ? ", shown" : ""}`,
    box: {
      x: 20 + index * (TAB.width + TAB.gap),
      y: 8,
      width: TAB.width,
      height: TAB.height,
    },
    text: name,
    value: null,
    isOn: page === current,
    activate: () => showPage(page),
  }));

/** Everything on the wide screen that can be pressed, as it is now. */
export const wideScreenTiles = (
  blueprint: Blueprint | null,
): readonly Tile[] => {
  const { page } = useCockpit.getState();

  return [...tabTiles(page), ...pageOf(page, blueprint).tiles()];
};

/** The cockpit's wide screen, read from what is set when it is drawn. */
export const paintWideScreen =
  (blueprint: Blueprint | null): Paint =>
  (painter) => {
    const { page, message } = useCockpit.getState();

    pageOf(page, blueprint).paint(painter);
    for (const tile of wideScreenTiles(blueprint)) paintTile(painter, tile);
    painter.text(message.toUpperCase(), 360, painter.height - 9, {
      ...LABEL,
      size: 10,
      align: "center",
    });

    return 0;
  };
