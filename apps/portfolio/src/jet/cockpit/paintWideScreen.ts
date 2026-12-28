import type { Paint } from "@/consoles";
import type { Blueprint } from "../blueprint";
import { useBoardOnScreen } from "./boardOnScreen";
import { boardTiles, paintBoard, roomOf } from "./pages/board";
import { headerTiles, paintTitle } from "./pages/header";
import { homePage } from "./pages/home";
import { dogfightPage } from "./pages/dogfight";
import { powerMapPage } from "./pages/powerMap";
import { testBenchPage } from "./pages/testBench";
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
import { screenSetupPage } from "./pages/screenSetup";
import { storesPage } from "./pages/stores";
import { isEngineBurning, systemsPage } from "./pages/systems";
import { tacticalPage } from "./pages/tactical";
import { flightStateTiles, TABS_X } from "./pages/flightState";
import { flyingSeat, type FlyingSeat } from "./seat";
import { TABS } from "./tabs";
import { type Page, paintTile, type Tile } from "./tile";
import { type PageId, pagesShown, showPage, useCockpit } from "./useCockpit";

const TAB_ROW = { end: 700, height: 30, gap: 4 } as const;

export const pageOf = (page: PageId, blueprint: Blueprint | null): Page =>
  ({
    home: homePage,
    overview: overviewPage(blueprint),
    systems: systemsPage,
    checklist: powerMapPage,
    engines: testBenchPage,
    tactical: isOnWheels()
      ? parkedTacticalPage(blueprint)
      : tacticalPage(blueprint),
    radar: isOnWheels() ? parkedRadarPage : radarPage,
    infrared: infraredPage,
    defence: isOnWheels() ? parkedDefencePage : defencePage,
    stores: isOnWheels() ? storesPage : flyingStoresPage,
    lights: lightsPage,
    setup: screenSetupPage,
    dogfight: dogfightPage,
  })[page];

/** In the air every page is one press away. */
const tabTiles = (seat: FlyingSeat, current: PageId): readonly Tile[] => {
  const pages = pagesShown();
  const width =
    (TAB_ROW.end - TABS_X + TAB_ROW.gap) / pages.length - TAB_ROW.gap;

  return pages.map((page, index) => ({
    id: `page-${page}`,
    spoken: `${TABS[page].spoken}${page === current ? ", shown" : ""}`,
    box: {
      x: TABS_X + index * (width + TAB_ROW.gap),
      y: 8,
      width,
      height: TAB_ROW.height,
    },
    text: TABS[page].name,
    value: null,
    isOn: page === current,
    look: page === "systems" && isEngineBurning(seat) ? "fire" : "plain",
    activate: () => showPage(page),
  }));
};

/** Everything on the wide screen that can be pressed, as it is now. */
export const wideScreenTiles = (
  blueprint: Blueprint | null,
): readonly Tile[] => {
  const { page } = useCockpit.getState();
  const { board, press } = useBoardOnScreen.getState();
  const seat = flyingSeat();

  if (board) return boardTiles(board, roomOf(board), press);

  const shown = pageOf(page, blueprint);

  if (shown.hasWholeScreen === true) return shown.tiles();

  return [
    ...(seat
      ? [...flightStateTiles(seat), ...tabTiles(seat, page)]
      : headerTiles(page)),
    ...shown.tiles(),
    // The weapons' page in the air has it large
    ...(seat && page === "stores" ? [] : [masterArmLine()]),
  ];
};

/** The cockpit's wide screen, read from what is set when it is drawn. */
export const paintWideScreen =
  (blueprint: Blueprint | null): Paint =>
  (painter) => {
    const { page, message } = useCockpit.getState();
    const { board, press } = useBoardOnScreen.getState();

    if (board) {
      paintBoard(painter, board, press);

      return 0;
    }

    const shown = pageOf(page, blueprint);

    shown.paint(painter);
    for (const tile of wideScreenTiles(blueprint)) paintTile(painter, tile);
    if (shown.hasWholeScreen === true) return 0;
    if (!flyingSeat()) paintTitle(painter, page);

    painter.text(message.toUpperCase(), 360, 211, {
      ...LABEL,
      size: 10,
      align: "center",
    });

    return 0;
  };
