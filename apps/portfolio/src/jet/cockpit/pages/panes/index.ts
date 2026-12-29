import type { Painter } from "@/consoles";
import type { Blueprint } from "../../../blueprint";
import { flyingSeat } from "../../seat";
import { TABS } from "../../tabs";
import { type Box, paintTile, type Tile } from "../../tile";
import { choosePane, type PageId, useCockpit } from "../../useCockpit";
import { isEngineBurning } from "../systems";
import { defencePane } from "./defence";
import { lightsPane } from "./lights";
import type { Pane } from "./pane";
import { radarPane, tacticalPane } from "./sensors";
import { storesPane } from "./stores";
import { systemsPane } from "./systems";

const PANES: Readonly<Partial<Record<PageId, Pane>>> = {
  tactical: tacticalPane,
  radar: radarPane,
  defence: defencePane,
  stores: storesPane,
  systems: systemsPane,
  lights: lightsPane,
};

/** Between the tabs and the foot of the screen. */
const ROOM: Box = { x: 20, y: 43, width: 680, height: 154 };
const GAP = 12;
const TITLE_HEIGHT = 18;
const TITLE_GAP = 5;

/** The place of a page on the wide screen, or null for the rows round them. */
export const paneAt = (x: number, y: number): PageId | null => {
  if (y < ROOM.y || y > ROOM.y + ROOM.height) return null;

  const { page, panes } = useCockpit.getState();
  const index = Math.floor(
    ((x - ROOM.x) / (ROOM.width + GAP)) * Math.max(panes.length, 1),
  );

  return panes.length === 0 ? page : (panes[index] ?? null);
};

/** The part of the screen that a page has, its title included. */
const partOf = (index: number, count: number): Box => {
  const width = (ROOM.width - GAP * (count - 1)) / count;

  return { ...ROOM, x: ROOM.x + index * (width + GAP), width };
};

const underTitle = (part: Box): Box => ({
  ...part,
  y: part.y + TITLE_HEIGHT + TITLE_GAP,
  height: part.height - TITLE_HEIGHT - TITLE_GAP,
});

/** The name of a part, and what the tabs are for once it is pressed. */
const titleTile = (page: PageId, part: Box, isChosen: boolean): Tile => {
  const seat = flyingSeat();
  const isBurning = page === "systems" && seat && isEngineBurning(seat);

  return {
    id: `pane-${page}`,
    spoken: `${TABS[page].spoken} part of the screen${isChosen ? ", the tabs change it" : ""}`,
    box: { ...part, height: TITLE_HEIGHT },
    text: page === "defence" ? "DEF / RWR" : TABS[page].name,
    value: null,
    isOn: isChosen,
    textSize: 11,
    look: isBurning === true ? "fire" : "plain",
    activate: () => choosePane(page),
  };
};

/** What can be pressed in each part. The same key in two of them is two keys. */
export const paneTiles = (
  panes: readonly PageId[],
  chosen: PageId,
): readonly Tile[] =>
  panes.flatMap((page, index) => {
    const part = partOf(index, panes.length);
    const tiles = PANES[page]?.tiles(underTitle(part)) ?? [];

    return [
      titleTile(page, part, page === chosen),
      ...tiles.map((tile) => ({ ...tile, id: `${page}-${tile.id}` })),
    ];
  });

/** Pages side by side, and a line between them. */
export const paintPanes = (
  painter: Painter,
  panes: readonly PageId[],
  blueprint: Blueprint | null,
): void => {
  for (const [index, page] of panes.entries()) {
    const part = partOf(index, panes.length);

    if (index > 0) {
      const x = part.x - GAP / 2;

      painter.stroke([x, part.y, x, part.y + part.height], "line");
    }
    PANES[page]?.paint(painter, underTitle(part), blueprint);
  }
};

/** One page by itself, as large as it is asked for, its name over it. */
export const paintLonePane = (
  painter: Painter,
  page: PageId,
  box: Box,
  blueprint: Blueprint | null,
): void => {
  const pane = PANES[page];

  painter.text(TABS[page].name, box.x, box.y + TITLE_HEIGHT / 2, {
    size: 12,
    isMono: true,
    shade: "bright",
  });
  if (!pane) return;

  const room = underTitle(box);

  pane.paint(painter, room, blueprint);
  for (const tile of pane.tiles(room)) paintTile(painter, tile);
};
