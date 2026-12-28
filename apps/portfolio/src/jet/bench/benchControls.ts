import { layout } from "@/consoles/theme";
import { navigate } from "@/router";
import type { ControlName } from "../checkSequence";
import type { Box } from "../cockpit/tile";
import { onOrOff } from "../power";
import {
  flight,
  type LightSwitch,
  moveControl,
  useJetSettings,
} from "../settings";
import { boxAt, CONTROLS, percent, rowBox } from "./benchLayout";
import { engines, startUp } from "./engineGroups";
import type { Control, Group, Slider } from "./group";
import { systems } from "./systemsGroup";
import { type GroupId, showGroup, useBench } from "./useBench";

export type { Control, Group, Slider } from "./group";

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

const checkButton = (): Control => {
  const { isCheckingControls, checkControls } = useJetSettings.getState();

  return {
    id: "check",
    shape: "button",
    spoken: isCheckingControls
      ? "Stop the control check"
      : "Run the control check",
    box: boxAt(0, 0, 52),
    text: isCheckingControls ? "Checking" : "Control check",
    isOn: isCheckingControls,
    activate: () => checkControls(!isCheckingControls),
  };
};

const surfaces: Group = {
  id: "surfaces",
  name: "Surfaces",
  controls: () => [
    checkButton(),
    {
      id: "neutral",
      shape: "button",
      spoken: "Put every control back to neutral",
      box: boxAt(1, 0, 52),
      text: "Neutral",
      isOn: false,
      activate: () => {
        for (const { id, rest } of surfaces.sliders) {
          moveControl(id as ControlName, rest);
        }
      },
    },
  ],
  sliders: [
    surface("pitch", "Pitch", boxAt(0, 70, 74)),
    surface("roll", "Roll", boxAt(1, 70, 74)),
    surface("yaw", "Yaw", boxAt(0, 152, 74)),
    surface("airbrake", "Air brake", boxAt(1, 152, 74), 0),
  ],
};

const LIGHTS: readonly { light: LightSwitch; name: string }[] = [
  { light: "navigation", name: "Position lights" },
  { light: "anticollision", name: "Anti-collision" },
  { light: "landing", name: "Landing lights" },
];

const lights: Group = {
  id: "lights",
  name: "Lights",
  controls: () => {
    const { lights: lit, toggleLight } = useJetSettings.getState();

    return LIGHTS.map(({ light, name }, index) => ({
      id: light,
      shape: "row",
      spoken: `${name}, ${lit[light] ? "on" : "off"}`,
      box: rowBox(0, index, CONTROLS.width),
      text: name,
      value: onOrOff(lit[light]),
      isOn: lit[light],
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

const TAB = { width: 128, height: 44, gap: 2 } as const;

/** The groups' names, over all of it. */
export const groupTabs = (): readonly Control[] => {
  const { group } = useBench.getState();

  return groups.map(({ id, name }, index) => ({
    id: `group-${id}`,
    shape: "tab",
    spoken: name.toLowerCase(),
    box: {
      x: layout.margin + index * (TAB.width + TAB.gap),
      y: layout.bodyY,
      width: TAB.width,
      height: TAB.height,
    },
    text: name,
    isOn: id === group,
    activate: () => showGroup(id),
  }));
};

const wayTo = (path: string, text: string, column: 0 | 1): Control => ({
  id: `way:${path}`,
  shape: "way",
  spoken: text,
  box: boxAt(column, CONTROLS.height + 6, 46),
  text,
  isOn: false,
  activate: () => navigate(path),
});

/** From the bench to the jet itself. */
export const ways: readonly Control[] = [
  wayTo("/jet", "Walk to the jet", 0),
  wayTo("/cockpit", "Sit in the cockpit", 1),
];
