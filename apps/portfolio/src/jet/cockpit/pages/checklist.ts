import type { Painter } from "@/consoles";
import type { PictureName } from "@/deck/board";
import {
  act,
  areEnginesOn,
  cautionsOf,
  type ChecklistId,
  type ChecklistItem,
  checklists,
  nextItem,
  readStatus,
  showChecklist,
  switchEverything,
  type StartSwitch,
  usePower,
  wrongSwitch,
} from "../../power";
import type { ControlId } from "../controls";
import { environmentCautions } from "../environment/environmentLines";
import { pointOut } from "../pointOut";
import type { Box, Page, Tile } from "../tile";
import { say } from "../useCockpit";
import { cardTile } from "./cardTile";
import { BODY_TOP, LABEL } from "./lines";

const GAP = 6;
/** The items share a row, each as wide as there is room for. */
const ITEMS = { x: 20, y: BODY_TOP, width: 680, height: 90 } as const;
const MOST_WIDTH = 165;
const FOOT = { y: BODY_TOP + 96, height: 54 } as const;
/** Beside the title: what the jet warns of. */
const CAUTIONS = { x: 700, y: 24.5 } as const;
const CAUTIONS_SHOWN = 2;

/** The switch in the cockpit for each item. */
const SWITCHES: Readonly<Record<string, ControlId>> = {
  battery: "battery",
  auxiliary: "auxiliary-power",
  master: "engine-master",
  left: "first-engine",
  right: "second-engine",
  external: "external-power",
  unplug: "external-power",
  throttle: "throttle",
  engines: "engine-master",
};

const PICTURES: Readonly<Record<string, PictureName>> = {
  battery: "battery",
  auxiliary: "auxiliary",
  master: "master",
  left: "firstEngine",
  right: "secondEngine",
  external: "plugged",
  unplug: "unplugged",
  throttle: "throttle",
  engines: "bothEngines",
};

const boxOf = (index: number, count: number): Box => {
  const width = Math.min((ITEMS.width - GAP * (count - 1)) / count, MOST_WIDTH);

  return { ...ITEMS, x: ITEMS.x + index * (width + GAP), width };
};

const itemTile = (
  item: ChecklistItem,
  box: Box,
  { index, next }: { index: number; next: ChecklistItem | null },
): Tile => {
  const status = readStatus();
  const isDone = item.isDone(status);
  const state = item.read(status);
  const { action, id, name } = item;

  return cardTile({
    id: `item-${id}`,
    spoken: `${index + 1}, ${name}, ${state.toLowerCase()}, ${isDone ? "checked" : item === next ? "next" : "to do"}`,
    box,
    text: name,
    note: state,
    picture: PICTURES[id] ?? "master",
    isDone,
    activate: () => {
      if (isDone) say(`${name}: checked`);
      else act(action);
    },
  });
};

const listTile = (id: ChecklistId, text: string, x: number): Tile => {
  const isShown = usePower.getState().checklist === id;

  return {
    id: `list-${id}`,
    spoken: `${text.toLowerCase()} checklist${isShown ? ", shown" : ""}`,
    box: { x, width: 111, ...FOOT },
    text,
    value: null,
    isOn: isShown,
    activate: () => showChecklist(id),
  };
};

const automaticTile = (): Tile => {
  const areOn = areEnginesOn();

  return cardTile({
    id: "automatic",
    spoken: areOn ? "Automatic shutdown" : "Automatic start",
    box: { x: 20, width: 220, ...FOOT },
    text: areOn ? "Stop it all" : "Start it all",
    picture: "bothEngines",
    isOn: usePower.getState().automatic !== null,
    activate: switchEverything,
  });
};

const START_SWITCHES: Readonly<Record<StartSwitch, ControlId>> = {
  ignition: "ignition",
  engineControl: "engine-control",
  fuelBoost: "fuel-boost",
};

/** The switch of an item, or the one that would keep it from working. */
const switchOf = ({ id }: ChecklistItem): ControlId | undefined => {
  const { power } = readStatus();
  const { left, right } = power.generatorSwitches;
  const wrong = wrongSwitch(power);

  // The jet's own power first: unplugged without it, everything goes dark
  if (id === "unplug" && !left) return "first-generator";
  if (id === "unplug" && !right) return "second-generator";

  return wrong && (id === "left" || id === "right")
    ? START_SWITCHES[wrong]
    : SWITCHES[id];
};

const whereTile = (next: ChecklistItem | null): Tile => {
  const control = next && switchOf(next);

  return cardTile({
    id: "where",
    spoken: next ? `Show the switch of ${next.name}` : "Every item is checked",
    box: { x: 246, width: 220, ...FOOT },
    text: next ? "Show the switch" : "All done",
    picture: "pointer",
    activate: () => {
      if (control) pointOut(control);
      else say("Checklist complete");
    },
  });
};

const paintCautions = (painter: Painter): void => {
  const { power, phases } = readStatus();
  const cautions = [...cautionsOf(power, phases), ...environmentCautions()];
  const more = cautions.length - CAUTIONS_SHOWN;
  const words = cautions.slice(0, CAUTIONS_SHOWN).join("  ·  ");

  painter.text(
    more > 0 ? `${words}  +${more}` : words,
    CAUTIONS.x,
    CAUTIONS.y,
    { ...LABEL, tracking: 0, shade: "bright", align: "right" },
  );
};

/** What to switch on, or off, and in which order: ticked by the jet itself. */
export const checklistPage: Page = {
  tiles: () => {
    const { checklist } = usePower.getState();
    const next = nextItem(checklist, readStatus());
    const items = checklists[checklist];

    return [
      ...items.map((item, index) =>
        itemTile(item, boxOf(index, items.length), { index, next }),
      ),
      automaticTile(),
      whereTile(next),
      listTile("start", "START-UP", 472),
      listTile("shutdown", "SHUTDOWN", 589),
    ];
  },
  paint: (painter) => {
    const { checklist } = usePower.getState();
    const next = nextItem(checklist, readStatus());

    paintCautions(painter);
    if (!next) return;

    const { x, y, width, height } = boxOf(
      checklists[checklist].indexOf(next),
      checklists[checklist].length,
    );

    // A second line round the one to do
    painter.outline(
      { x: x - 2.5, y: y - 2.5, width: width + 5, height: height + 5 },
      "bright",
    );
  },
};
