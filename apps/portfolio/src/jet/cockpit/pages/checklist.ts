import type { Painter } from "@/consoles";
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
import { isOnWheels } from "../../sensors";
import { pointOut } from "../pointOut";
import type { Box, Page, Tile } from "../tile";
import { say } from "../useCockpit";
import { BODY_TOP, LABEL } from "./lines";
import { interlockWords } from "./parked/interlocks";

const ITEM = { width: 164, height: 46, gap: 8 } as const;
const COLUMNS = 4;
const FOOT = { y: BODY_TOP + 106, height: 27 } as const;
/** Where the cautions are: the last place, which no item takes. */
const CAUTIONS = { x: 536, y: BODY_TOP + 60 } as const;

const CAUTION_LINES = 3;

/** The switch in the cockpit for each item. */
const SWITCHES: Readonly<Record<string, ControlId>> = {
  battery: "battery",
  auxiliary: "auxiliary-power",
  master: "engine-master",
  left: "first-engine",
  right: "second-engine",
  external: "external-power",
  throttle: "throttle",
  engines: "engine-master",
};

const boxOf = (index: number): Box => ({
  x: 20 + (index % COLUMNS) * (ITEM.width + ITEM.gap),
  y: BODY_TOP + Math.floor(index / COLUMNS) * (ITEM.height + 6),
  width: ITEM.width,
  height: ITEM.height,
});

const itemTile = (
  item: ChecklistItem,
  index: number,
  next: ChecklistItem | null,
): Tile => {
  const status = readStatus();
  const isDone = item.isDone(status);
  const state = item.read(status);
  const { action, id, name } = item;

  return {
    id: `item-${id}`,
    spoken: `${index + 1}, ${name}, ${state.toLowerCase()}, ${isDone ? "checked" : item === next ? "next" : "to do"}`,
    box: boxOf(index),
    text: `${index + 1}  ${name.toUpperCase()}`,
    value: `${isDone ? "✓ " : ""}${state.toUpperCase()}`,
    isOn: isDone,
    textSize: 14,
    activate: () => {
      if (action === null) say(`${name}: they follow their engines`);
      else if (isDone) say(`${name}: checked`);
      else act(action);
    },
  };
};

const listTile = (id: ChecklistId, text: string, x: number): Tile => {
  const isShown = usePower.getState().checklist === id;

  return {
    id: `list-${id}`,
    spoken: `${text.toLowerCase()} checklist${isShown ? ", shown" : ""}`,
    box: { x, width: 120, ...FOOT },
    text,
    value: null,
    isOn: isShown,
    activate: () => showChecklist(id),
  };
};

const automaticTile = (): Tile => {
  const text = areEnginesOn() ? "AUTO SHUTDOWN" : "AUTO START";

  return {
    id: "automatic",
    spoken: areEnginesOn() ? "Automatic shutdown" : "Automatic start",
    box: { x: 276, width: 164, ...FOOT },
    text,
    value: null,
    isOn: usePower.getState().automatic !== null,
    activate: switchEverything,
  };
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

  if (id === "generators") {
    if (!left) return "first-generator";

    return right ? undefined : "second-generator";
  }

  return wrong && (id === "left" || id === "right")
    ? START_SWITCHES[wrong]
    : SWITCHES[id];
};

const whereTile = (next: ChecklistItem | null): Tile => {
  const control = next && switchOf(next);

  return {
    id: "where",
    spoken: next ? `Show the switch of ${next.name}` : "Every item is checked",
    box: { x: 448, width: 252, ...FOOT },
    text: next ? "SHOW ME THE SWITCH" : "COMPLETE",
    value: null,
    isOn: false,
    activate: () => {
      if (control) pointOut(control);
      else say(next ? "Generators come by themselves" : "Checklist complete");
    },
  };
};

const paintCautions = (painter: Painter): void => {
  const { power, phases } = readStatus();
  const cautions = [...cautionsOf(power, phases), ...environmentCautions()];
  const isAll = cautions.length <= CAUTION_LINES;
  const lines = isAll
    ? cautions
    : [
        ...cautions.slice(0, CAUTION_LINES - 1),
        `+${cautions.length - CAUTION_LINES + 1} MORE`,
      ];

  for (const [index, caution] of lines.entries()) {
    painter.text(caution, CAUTIONS.x, CAUTIONS.y + index * 14, {
      ...LABEL,
      shade: "bright",
    });
  }
  if (cautions.length === 0) {
    painter.text("NO CAUTION", CAUTIONS.x, CAUTIONS.y, LABEL);
  }
};

/** What to switch on, or off, and in which order: ticked by the jet itself. */
export const checklistPage: Page = {
  tiles: () => {
    const { checklist } = usePower.getState();
    const next = nextItem(checklist, readStatus());

    return [
      ...checklists[checklist].map((item, index) =>
        itemTile(item, index, next),
      ),
      listTile("start", "START-UP", 20),
      listTile("shutdown", "SHUTDOWN", 148),
      automaticTile(),
      whereTile(next),
    ];
  },
  paint: (painter) => {
    const { checklist } = usePower.getState();
    const next = nextItem(checklist, readStatus());

    paintCautions(painter);
    if (isOnWheels()) {
      painter.text(interlockWords(), 360, 191, {
        ...LABEL,
        size: 10,
        tracking: 0,
        align: "center",
        shade: "body",
      });
    }
    if (!next) return;

    const { x, y, width, height } = boxOf(checklists[checklist].indexOf(next));

    // A second line round the one to do
    painter.outline(
      { x: x - 2.5, y: y - 2.5, width: width + 5, height: height + 5 },
      "bright",
    );
  },
};
