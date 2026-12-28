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
import { useCockpit } from "../useCockpit";
import { paintSteps } from "./board";
import { cardTile } from "./cardTile";
import { BODY_TOP, LABEL } from "./lines";

const ROOM = { y: BODY_TOP, height: 150 } as const;
const GAP = 6;
/** Two answers of a size, or what is next with less beside it. */
const HALF = { width: 337, ...ROOM } as const;
const NEXT = { x: 20, ...HALF } as const;
const BESIDE = {
  x: NEXT.x + NEXT.width + GAP,
  width: 680 - NEXT.width - GAP,
  ...ROOM,
} as const;
const CAUTION = { x: 222, y: 24.5 } as const;
const STEPS = { x: 700, y: 24.5 } as const;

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

/** What is next, large. A press does it, unless it is done by itself. */
const nextTile = (item: ChecklistItem): Tile => {
  const { action, id, name } = item;
  const state = item.read(readStatus());

  return cardTile({
    id: `item-${id}`,
    spoken: `${name}, ${state.toLowerCase()}, next`,
    box: NEXT,
    text: name,
    note: state,
    picture: PICTURES[id] ?? "master",
    activate: () => act(action),
  });
};

/** All of it by itself, one way or the other. */
const automaticTile = (box: Box): Tile => {
  const areOn = areEnginesOn();

  return cardTile({
    id: "automatic",
    spoken: areOn ? "Automatic shutdown" : "Automatic start",
    box,
    text: areOn ? "Shut down" : "Start up",
    note: "All by itself",
    picture: "bothEngines",
    activate: switchEverything,
  });
};

const byHandTile = (box: Box): Tile =>
  cardTile({
    id: "by-hand",
    spoken: "Step by step, by hand",
    box,
    text: "Step by step",
    note: "By your hand",
    picture: "master",
    activate: () => {
      showChecklist(areEnginesOn() ? "shutdown" : "start");
      useCockpit.setState({ isByHand: true });
    },
  });

/** Every item is ticked: that is all, and leads back. */
const doneTile = (checklist: ChecklistId): Tile =>
  cardTile({
    id: "all-done",
    spoken: "Every item is checked: back",
    box: { ...NEXT, width: 680 },
    text: checklist === "start" ? "Engines running" : "Jet is off",
    picture: checklist === "start" ? "bothEngines" : "unplugged",
    isDone: true,
    activate: () => useCockpit.setState({ isByHand: false }),
  });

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

const whereTile = (next: ChecklistItem): Tile => {
  const control = switchOf(next);

  return cardTile({
    id: "where",
    spoken: `Show the switch of ${next.name}`,
    box: BESIDE,
    text: "Show the switch",
    picture: "pointer",
    activate: () => {
      if (control) pointOut(control);
    },
  });
};

/** Whether the steps are shown: gone through by hand, or by themselves. */
const areStepsShown = (): boolean =>
  useCockpit.getState().isByHand || usePower.getState().automatic !== null;

const readTiles = (): readonly Tile[] => {
  if (!areStepsShown()) {
    return [
      automaticTile({ x: 20, ...HALF }),
      byHandTile({ x: 20 + HALF.width + GAP, ...HALF }),
    ];
  }

  const { checklist, automatic } = usePower.getState();
  const next = nextItem(checklist, readStatus());

  if (!next) return [doneTile(checklist)];

  return [
    nextTile(next),
    automatic === null ? whereTile(next) : automaticTile(BESIDE),
  ];
};

/** The first thing that the jet warns of, beside the title. */
const paintCaution = (painter: Painter): void => {
  const { power, phases } = readStatus();
  const [first] = [...cautionsOf(power, phases), ...environmentCautions()];

  if (first !== undefined) painter.text(first, CAUTION.x, CAUTION.y, LABEL);
};

/** What to switch on, or off, one step at a time or all by itself. */
export const checklistPage: Page = {
  tiles: readTiles,
  paint: (painter) => {
    if (!areStepsShown()) return;

    const { checklist } = usePower.getState();
    const status = readStatus();
    const items = checklists[checklist];
    const at = items.filter((item) => item.isDone(status)).length;

    paintCaution(painter);
    paintSteps(painter, { at, count: items.length }, STEPS, 1);
  },
};
