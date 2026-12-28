import type { Painter } from "@/consoles";
import { GROUPS, TABS } from "../tabs";
import type { Tile } from "../tile";
import { type PageId, readPage, useCockpit } from "../useCockpit";

/** The same row as the menu of the dogfight has. */
const ROW = { x: 20, y: 11, height: 27, right: 700 } as const;
const BACK_WIDTH = 84;
const TAB = { width: 72, gap: 5 } as const;
const TITLE = { x: ROW.x + BACK_WIDTH + 16, size: 17 } as const;

const besideOf = (page: PageId): readonly PageId[] =>
  GROUPS.find((group) => group.includes(page)) ?? [];

/** From a page's second question to its first, and from that to all pages. */
const wayBack = (): Pick<Tile, "id" | "spoken" | "activate"> => {
  const { hardpoint, isByHand } = useCockpit.getState();

  return hardpoint === null && !isByHand
    ? {
        id: "page-home",
        spoken: "Back to the first page",
        activate: () => readPage("home"),
      }
    : {
        id: "step-back",
        spoken: "Back by a step",
        activate: () =>
          useCockpit.setState({ hardpoint: null, isByHand: false }),
      };
};

/** What leads back from a page of the parked jet, and to those beside it. */
export const headerTiles = (current: PageId): readonly Tile[] => {
  const pages = besideOf(current);
  const left = ROW.right - pages.length * (TAB.width + TAB.gap) + TAB.gap;
  const { y, height } = ROW;

  return [
    {
      ...wayBack(),
      box: { x: ROW.x, y, width: BACK_WIDTH, height },
      text: "BACK",
      value: null,
      isOn: false,
      textSize: 13,
    },
    ...pages.map((page, index) => ({
      id: `page-${page}`,
      spoken: `${TABS[page].spoken}${page === current ? ", shown" : ""}`,
      box: {
        x: left + index * (TAB.width + TAB.gap),
        y,
        width: TAB.width,
        height,
      },
      text: TABS[page].name,
      value: null,
      isOn: page === current,
      activate: () => readPage(page),
    })),
  ];
};

export const paintTitle = (painter: Painter, page: PageId): void =>
  painter.text(TABS[page].title, TITLE.x, ROW.y + ROW.height / 2, {
    size: TITLE.size,
    shade: "bright",
  });
