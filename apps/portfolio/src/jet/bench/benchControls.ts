import { navigate } from "@/router";
import type { ControlName } from "../checkSequence";
import type { Box, Tile } from "../cockpit/tile";
import {
  flight,
  type LightSwitch,
  moveControl,
  useJetSettings,
} from "../settings";
import { boxAt, CONTROLS, percent, TILE_TEXT } from "./benchLayout";
import { engines, startUp } from "./engineGroups";
import type { Group, Slider } from "./group";
import { systems } from "./systemsGroup";
import { type GroupId, showGroup, useBench } from "./useBench";

export type { Group, Slider } from "./group";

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
export const groups: readonly Group[] = [
  engines,
  startUp,
  surfaces,
  systems,
  lights,
];

export const groupNamed = (id: GroupId): Group =>
  groups.find((group) => group.id === id)!;

const TAB = { width: 124, height: 44, gap: 7 } as const;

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
    textSize: 22,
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
