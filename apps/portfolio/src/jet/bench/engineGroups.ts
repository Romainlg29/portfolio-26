import {
  type EngineSide,
  engineReadings,
  isReheatLit,
  MAXIMUM_THROTTLE,
  REHEAT_THROTTLE,
  toCelsius,
  useEngines,
} from "../engines";
import type { Box } from "../cockpit/tile";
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
import { boxAt, CONTROLS, HALF, percent } from "./benchLayout";
import type { Control, Dial, Group, Slider } from "./group";
import { showGroup } from "./useBench";

/** A procedure's last word: its ticks, and the dials, say as much. */
const COMPLETE = /^(Start-up|Shutdown) complete/;

/** What the last switch did, or why it did nothing. */
export const lastMessage = (): string => {
  const { message } = usePower.getState();

  return COMPLETE.test(message) ? "" : message;
};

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

/** It says what it does, and the dials under it say what the engines do. */
const engineButton = (): Control => {
  const isOn = areEnginesOn();
  const text = isOn ? "Stop the engines" : "Start the engines";

  return {
    id: "engines",
    shape: "button",
    spoken: `${text}, now ${describeEngines()}`,
    box: boxAt(0, 0, 52, CONTROLS.width),
    text,
    isOn,
    activate: isOn ? stopEverything : startAndShow,
  };
};

const throttle: Slider = {
  id: "throttle",
  label: "Throttle",
  box: boxAt(0, 152, 80, CONTROLS.width),
  minimum: 0,
  maximum: MAXIMUM_THROTTLE,
  step: 0.05,
  detent: { at: REHEAT_THROTTLE, label: "Afterburner" },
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
  name: "Engines",
  controls: () => [engineButton()],
  sliders: [throttle],
  dials: engineDials,
  message: lastMessage,
};

/** Where the items are, over the list's two buttons. */
const LIST = { height: 176, tallest: 60 } as const;

/** Two a row, and a last one without a neighbour has the row. */
const itemBox = (index: number, count: number): Box => {
  const rows = Math.ceil(count / 2);
  const height = Math.min(LIST.tallest, LIST.height / rows);
  const isAlone = index === count - 1 && index % 2 === 0;

  return boxAt(
    index % 2 === 0 ? 0 : 1,
    Math.floor(index / 2) * height,
    height,
    isAlone ? CONTROLS.width : HALF,
  );
};

/** Words the lack of a tick says already, and those of what is under way. */
const SHORT_WORDS: Readonly<Record<string, string>> = {
  On: "",
  Off: "",
  Running: "",
  Starting: "…",
  Stopping: "…",
};

const itemRow = (
  { id, name, action, isDone: isDoneIn, read }: ChecklistItem,
  index: number,
  { count, nextId }: { count: number; nextId: string | undefined },
): Control => {
  const status = readStatus();
  const isDone = isDoneIn(status);
  const state = read(status);
  const isNext = id === nextId;
  const order = isDone ? "checked" : isNext ? "next" : "to do";

  return {
    id: `item-${id}`,
    shape: "row",
    spoken: `${index + 1}, ${name}, ${state.toLowerCase()}, ${order}`,
    box: itemBox(index, count),
    text: name,
    mark: isDone ? "✓" : `${index + 1}`,
    value: isDone ? "" : (SHORT_WORDS[state] ?? state),
    isOn: isDone,
    isNext,
    activate: () => {
      if (!isDone) act(action);
    },
  };
};

const LIST_BUTTON = { down: 180, height: 44 } as const;

/** What the list does by itself, and the other list. */
const listButtons = (): readonly Control[] => {
  const { checklist, automatic } = usePower.getState();
  const isStart = checklist === "start";
  const { down, height } = LIST_BUTTON;

  return [
    {
      id: "automatic",
      shape: "button",
      spoken: isStart
        ? "Do the whole start-up by itself"
        : "Do the whole shutdown by itself",
      box: boxAt(0, down, height),
      text: "Automatic",
      isOn: automatic !== null,
      activate: isStart ? startEverything : stopEverything,
    },
    {
      id: "other-list",
      shape: "button",
      spoken: `Show the ${isStart ? "shutdown" : "start-up"} checklist`,
      box: boxAt(1, down, height),
      text: isStart ? "Shutdown" : "Start-up",
      isOn: false,
      activate: () => showChecklist(isStart ? "shutdown" : "start"),
    },
  ];
};

/** The checklist: each item is its switch, and ticks when the jet is so. */
export const startUp: Group = {
  id: "start-up",
  name: "Start-up",
  controls: () => {
    const { checklist } = usePower.getState();
    const items = checklists[checklist];
    const nextId = nextItem(checklist, readStatus())?.id;

    return [
      ...items.map((item, index) =>
        itemRow(item, index, { count: items.length, nextId }),
      ),
      ...listButtons(),
    ];
  },
  sliders: [],
  message: lastMessage,
};
