import {
  type EngineSide,
  engineReadings,
  isReheatLit,
  MAXIMUM_THROTTLE,
  REHEAT_THROTTLE,
  toCelsius,
  useEngines,
} from "../engines";
import type { Box, Tile } from "../cockpit/tile";
import { burnNextFuel, fuelName, nextFuelName } from "../fuel";
import {
  act,
  areEnginesOn,
  type ChecklistItem,
  checklists,
  nextItem,
  readStatus,
  showChecklist,
  startEverything,
  stopEverything,
  usePower,
} from "../power";
import { flight } from "../settings";
import { boxAt, CONTROLS, HALF, percent, TILE_TEXT } from "./benchLayout";
import type { Dial, Group, Slider } from "./group";
import { showGroup } from "./useBench";

/** What the last switch did, or why it did nothing. */
const lastMessage = (): string => usePower.getState().message;

/** What the engines do now, the afterburner told apart. */
const describeEngines = (): string => {
  const { phase } = useEngines.getState();

  return phase === "running" && isReheatLit()
    ? "running, afterburner lit"
    : phase;
};

/** Starts it all by itself, on the list that ticks as it goes. */
const startAndShow = (): void => {
  showGroup("start-up");
  startEverything();
};

const engineTile = (): Tile => {
  const { phase } = useEngines.getState();
  const isOn = areEnginesOn();
  const text = isOn ? "Stop the engines" : "Start the engines";

  return {
    id: "engines",
    spoken: `${text}, now ${describeEngines()}`,
    box: boxAt(0, 0, 62),
    text: `Engines ${phase}`,
    value: text,
    isOn,
    textSize: TILE_TEXT,
    isPlain: true,
    activate: isOn ? stopEverything : startAndShow,
  };
};

/** What they burn: each press fills up with the next, burning or not. */
const fuelTile = (): Tile => ({
  id: "fuel",
  spoken: `Fuel: ${fuelName()}. Change to ${nextFuelName()}`,
  box: boxAt(1, 0, 62),
  text: "Fuel",
  value: fuelName(),
  isOn: false,
  textSize: TILE_TEXT,
  isPlain: true,
  activate: burnNextFuel,
});

const throttle: Slider = {
  id: "throttle",
  label: "Throttle",
  box: boxAt(0, 142, 74, CONTROLS.width),
  minimum: 0,
  maximum: MAXIMUM_THROTTLE,
  step: 0.05,
  detent: { at: REHEAT_THROTTLE, label: "REHEAT" },
  read: () => flight.values.throttle,
  write: (value) => flight.set({ throttle: value }),
  rest: 0,
  describe: (value) =>
    value > REHEAT_THROTTLE ? `${percent(value)}, afterburner` : percent(value),
};

const celsius = (side: EngineSide): string =>
  `${Math.round(toCelsius(engineReadings[side].exhaustKelvins) / 5) * 5} °C`;

/** The dials, in steps coarse enough to be still when the engines are. */
const engineDials = (): readonly Dial[] => {
  const { left, right } = engineReadings;

  return [
    ["Fan", percent(left.fanShare), percent(right.fanShare)],
    ["Core", percent(left.coreShare), percent(right.coreShare)],
    ["Exhaust", celsius("left"), celsius("right")],
  ];
};

export const engines: Group = {
  id: "engines",
  name: "ENGINES",
  tiles: () => [engineTile(), fuelTile()],
  sliders: [throttle],
  dials: engineDials,
  message: lastMessage,
};

const ITEM = { height: 50, step: 54, textSize: 20 } as const;

const itemBox = (index: number): Box =>
  boxAt(
    index % 2 === 0 ? 0 : 1,
    Math.floor(index / 2) * ITEM.step,
    ITEM.height,
  );

/** The place of the item to do, for it to be made out. */
const nextBox = (): Box | null => {
  const { checklist } = usePower.getState();
  const next = nextItem(checklist, readStatus());

  return next && itemBox(checklists[checklist].indexOf(next));
};

const itemTile = (
  item: ChecklistItem,
  index: number,
  next: ChecklistItem | null,
): Tile => {
  const status = readStatus();
  const isDone = item.isDone(status);
  const state = item.read(status);
  const { id, name, action } = item;
  const order = isDone ? "checked" : item === next ? "next" : "to do";

  return {
    id: `item-${id}`,
    spoken: `${index + 1}, ${name}, ${state.toLowerCase()}, ${order}`,
    box: itemBox(index),
    text: `${index + 1}  ${name}`,
    value: `${isDone ? "✓ " : ""}${state}`,
    isOn: isDone,
    textSize: ITEM.textSize,
    isPlain: true,
    activate: () => {
      if (!isDone) act(action);
    },
  };
};

const QUARTER = (HALF - CONTROLS.gap) / 2;

/** Half of the last place: what the list does by itself, or the other list. */
const cornerTile = (
  part: Pick<Tile, "id" | "spoken" | "text" | "isOn" | "activate">,
  isSecond: boolean,
): Tile => {
  const box = boxAt(1, 3 * ITEM.step, ITEM.height, QUARTER);

  return {
    ...part,
    value: null,
    box: { ...box, x: box.x + (isSecond ? QUARTER + CONTROLS.gap : 0) },
    textSize: ITEM.textSize,
    isPlain: true,
  };
};

const cornerTiles = (): readonly Tile[] => {
  const { checklist, automatic } = usePower.getState();
  const isStart = checklist === "start";

  return [
    cornerTile(
      {
        id: "automatic",
        spoken: isStart
          ? "Do the whole start-up by itself"
          : "Do the whole shutdown by itself",
        text: "Automatic",
        isOn: automatic !== null,
        activate: isStart ? startEverything : stopEverything,
      },
      false,
    ),
    cornerTile(
      {
        id: "other-list",
        spoken: `Show the ${isStart ? "shutdown" : "start-up"} checklist`,
        text: isStart ? "Shutdown" : "Start-up",
        isOn: false,
        activate: () => showChecklist(isStart ? "shutdown" : "start"),
      },
      true,
    ),
  ];
};

/** The checklist: each item is its switch, and ticks when the jet is so. */
export const startUp: Group = {
  id: "start-up",
  name: "START-UP",
  tiles: () => {
    const { checklist } = usePower.getState();
    const next = nextItem(checklist, readStatus());

    return [
      ...checklists[checklist].map((item, index) =>
        itemTile(item, index, next),
      ),
      ...cornerTiles(),
    ];
  },
  sliders: [],
  next: nextBox,
  message: lastMessage,
};
