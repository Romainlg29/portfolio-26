import { navigate } from "@/router";
import type { Box, Tile } from "../cockpit/tile";
import type { ControlName } from "../checkSequence";
import {
  engineReadings,
  MAXIMUM_THROTTLE,
  REHEAT_THROTTLE,
  useEngines,
} from "../engines";
import {
  flight,
  type LightSwitch,
  moveControl,
  useJetSettings,
} from "../settings";
import { type GroupId, showGroup, useBench } from "./useBench";

/** Something moved along a track, on the screen and as an input of the page. */
export type Slider = {
  id: string;
  label: string;
  box: Box;
  minimum: number;
  maximum: number;
  step: number;
  /** Where something begins on its way, with its name */
  detent?: { at: number; label: string };
  read: () => number;
  write: (value: number) => void;
  /** Where Enter puts it back to */
  rest: number;
  describe: (value: number) => string;
};

/** One part of the bench: all there is to press, to move and to be told. */
export type Group = {
  id: GroupId;
  name: string;
  tiles: () => readonly Tile[];
  sliders: readonly Slider[];
  /** What is read on it, a name and a value each */
  dials?: () => readonly (readonly [string, string])[];
  /** Something that is as it is, and why */
  note?: { title: string; value: string; reason: string; box: Box };
};

/** Where the controls are, right of the jet's plan. */
export const CONTROLS = { x: 272, y: 150, width: 412, gap: 12 } as const;

const HALF = (CONTROLS.width - CONTROLS.gap) / 2;
/** Large, for a monitor seen across the desk. */
const TILE_TEXT = 25;

const boxAt = (
  column: 0 | 1,
  down: number,
  height: number,
  width: number = HALF,
): Box => ({
  x: CONTROLS.x + column * (HALF + CONTROLS.gap),
  y: CONTROLS.y + down,
  width,
  height,
});

const percent = (value: number): string => `${Math.round(value * 100)} %`;

/** What the engines do now, the afterburner told apart. */
export const describeEngines = (): string => {
  const { phase } = useEngines.getState();

  return phase === "running" && engineReadings.reheatShare > 0
    ? "running, afterburner lit"
    : phase;
};

const engineTile = (): Tile => {
  const { phase, start, stop } = useEngines.getState();
  const isTurning = phase === "running" || phase === "starting";
  const text = isTurning ? "Stop the engines" : "Start the engines";

  return {
    id: "engines",
    spoken: `${text}, now ${describeEngines()}`,
    box: boxAt(0, 0, 62, CONTROLS.width),
    text: `Engines ${phase}`,
    value: text,
    isOn: isTurning,
    textSize: TILE_TEXT,
    isPlain: true,
    activate: isTurning ? stop : start,
  };
};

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

const ZERO_CELSIUS_KELVINS = 273.15;

/** The dials, in steps coarse enough to be still when the engines are. */
const engineDials = (): readonly (readonly [string, string])[] => {
  const { fanShare, coreShare, exhaustKelvins } = engineReadings;
  const celsius = exhaustKelvins - ZERO_CELSIUS_KELVINS;

  return [
    ["Fan", percent(fanShare)],
    ["Core", percent(coreShare)],
    ["Exhaust", `${Math.round(celsius / 5) * 5} °C`],
  ];
};

const engines: Group = {
  id: "engines",
  name: "ENGINES",
  tiles: () => [engineTile()],
  sliders: [throttle],
  dials: engineDials,
};

const surface = (
  name: ControlName,
  label: string,
  box: Box,
  minimum: -1 | 0 = -1,
): Slider => ({
  id: name,
  label,
  box,
  minimum,
  maximum: 1,
  step: 0.1,
  read: () => flight.values[name],
  write: (value) => moveControl(name, value),
  rest: 0,
  describe: percent,
});

const checkTile = (): Tile => {
  const { isCheckingControls, checkControls } = useJetSettings.getState();
  const text = isCheckingControls ? "Checking" : "Control check";

  return {
    id: "check",
    spoken: isCheckingControls
      ? "Stop the control check"
      : "Run the control check",
    box: boxAt(0, 0, 58),
    text,
    value: null,
    isOn: isCheckingControls,
    textSize: TILE_TEXT,
    isPlain: true,
    activate: () => checkControls(!isCheckingControls),
  };
};

const surfaces: Group = {
  id: "surfaces",
  name: "SURFACES",
  tiles: () => [
    checkTile(),
    {
      id: "neutral",
      spoken: "Put every control back to neutral",
      box: boxAt(1, 0, 58),
      text: "Neutral",
      value: null,
      isOn: false,
      textSize: TILE_TEXT,
      isPlain: true,
      activate: () => {
        for (const { id, rest } of surfaces.sliders) {
          moveControl(id as ControlName, rest);
        }
      },
    },
  ],
  sliders: [
    surface("pitch", "Pitch", boxAt(0, 66, 74)),
    surface("roll", "Roll", boxAt(1, 66, 74)),
    surface("yaw", "Yaw", boxAt(0, 142, 74)),
    surface("airbrake", "Air brake", boxAt(1, 142, 74), 0),
  ],
};

const openingTile = (
  { id, name, isOpen }: { id: string; name: string; isOpen: boolean },
  column: 0 | 1,
  activate: () => void,
): Tile => ({
  id,
  spoken: `${isOpen ? "Shut" : "Open"} the ${name.toLowerCase()}, now ${isOpen ? "open" : "shut"}`,
  box: boxAt(column, 0, 100),
  text: name,
  value: isOpen ? "OPEN" : "SHUT",
  isOn: isOpen,
  textSize: TILE_TEXT,
  isPlain: true,
  activate,
});

const systems: Group = {
  id: "systems",
  name: "SYSTEMS",
  tiles: () => {
    const { isCanopyOpen, isBayOpen, toggleCanopy, toggleBay } =
      useJetSettings.getState();

    return [
      openingTile(
        { id: "canopy", name: "Canopy", isOpen: isCanopyOpen },
        0,
        toggleCanopy,
      ),
      openingTile(
        { id: "bay", name: "Weapon bay", isOpen: isBayOpen },
        1,
        toggleBay,
      ),
    ];
  },
  sliders: [],
  note: {
    title: "Landing gear",
    value: "DOWN",
    reason: "It stays down: the jet stands on it.",
    box: boxAt(0, 124, 80, CONTROLS.width),
  },
};

const LIGHTS: readonly { light: LightSwitch; name: string }[] = [
  { light: "navigation", name: "Position lights" },
  { light: "anticollision", name: "Beacons" },
  { light: "landing", name: "Landing lights" },
];

const lights: Group = {
  id: "lights",
  name: "LIGHTS",
  tiles: () => {
    const { lights: lit, toggleLight } = useJetSettings.getState();

    return LIGHTS.map(({ light, name }, index) => ({
      id: light,
      spoken: `${name}, ${lit[light] ? "on" : "off"}`,
      box: boxAt(0, index * 74, 66, CONTROLS.width),
      text: name,
      value: lit[light] ? "ON" : "OFF",
      isOn: lit[light],
      textSize: TILE_TEXT,
      isPlain: true,
      activate: () => toggleLight(light),
    }));
  },
  sliders: [],
};

/**
 * All the bench can do. The screen paints it, and the page repeats it as real
 * buttons and sliders, so the two cannot differ.
 */
export const groups: readonly Group[] = [engines, surfaces, systems, lights];

export const groupNamed = (id: GroupId): Group =>
  groups.find((group) => group.id === id)!;

const TAB = { width: 156, height: 44, gap: 8 } as const;

/** The groups' names, over all of it. */
export const groupTiles = (): readonly Tile[] => {
  const { group } = useBench.getState();

  return groups.map(({ id, name }, index) => ({
    id: `group-${id}`,
    spoken: name.toLowerCase(),
    box: {
      x: 36 + index * (TAB.width + TAB.gap),
      y: 94,
      width: TAB.width,
      height: TAB.height,
    },
    text: name,
    value: null,
    isOn: id === group,
    textSize: TILE_TEXT,
    isPlain: true,
    activate: () => showGroup(id),
  }));
};

const wayTile = (path: string, text: string, column: 0 | 1): Tile => ({
  id: `way:${path}`,
  spoken: text,
  box: boxAt(column, 228, 50),
  text,
  value: null,
  isOn: false,
  textSize: 22,
  isPlain: true,
  activate: () => navigate(path),
});

/** From the bench to the jet itself. */
export const ways: readonly Tile[] = [
  wayTile("/jet", "Walk to the jet", 0),
  wayTile("/cockpit", "Sit in the cockpit", 1),
];
