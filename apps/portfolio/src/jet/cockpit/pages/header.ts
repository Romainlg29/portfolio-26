import type { Painter } from "@/consoles";
import { GROUPS, TABS } from "../tabs";
import type { Tile } from "../tile";
import { type PageId, readPage } from "../useCockpit";

/** The same row as the menu of the dogfight has. */
const ROW = { x: 20, y: 11, height: 27, right: 700 } as const;
const BACK_WIDTH = 84;
const TAB = { width: 72, gap: 5 } as const;
const TITLE = { x: ROW.x + BACK_WIDTH + 16, size: 17 } as const;

const besideOf = (page: PageId): readonly PageId[] =>
  GROUPS.find((group) => group.includes(page)) ?? [];

/** What leads back from a page of the parked jet, and to those beside it. */
export const headerTiles = (current: PageId): readonly Tile[] => {
  const pages = besideOf(current);
  const left = ROW.right - pages.length * (TAB.width + TAB.gap) + TAB.gap;
  const { y, height } = ROW;

  return [
    {
      id: "page-home",
      spoken: "Back to the first page",
      box: { x: ROW.x, y, width: BACK_WIDTH, height },
      text: "BACK",
      value: null,
      isOn: false,
      textSize: 13,
      activate: () => readPage("home"),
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
