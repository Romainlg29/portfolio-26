import type { Tile } from "../cockpit/tile";
import {
  act,
  isGeneratorOnLine,
  onOrOff,
  type PowerAction,
  type PowerStatus,
  readAuxiliary,
  readStatus,
  usePower,
} from "../power";
import { useJetSettings } from "../settings";
import { boxAt, CONTROLS } from "./benchLayout";
import type { Group } from "./group";

const TILE = { height: 58, textSize: 23 } as const;

const openingTile = (
  { id, name, isOpen }: { id: string; name: string; isOpen: boolean },
  column: 0 | 1,
  activate: () => void,
): Tile => ({
  id,
  spoken: `${isOpen ? "Shut" : "Open"} the ${name.toLowerCase()}, now ${isOpen ? "open" : "shut"}`,
  box: boxAt(column, 0, TILE.height),
  text: name,
  value: isOpen ? "OPEN" : "SHUT",
  isOn: isOpen,
  textSize: TILE.textSize,
  isPlain: true,
  activate,
});

/** What can feed the jet with its engines off. */
type Source = {
  id: string;
  name: string;
  spokenName: string;
  isSet: (status: PowerStatus) => boolean;
  read: (status: PowerStatus) => string;
  on: PowerAction;
  off: PowerAction;
};

const SOURCES: readonly Source[] = [
  {
    id: "source-battery",
    name: "Battery",
    spokenName: "Battery",
    isSet: ({ power }) => power.battery,
    read: ({ power }) => onOrOff(power.battery),
    on: "battery-on",
    off: "battery-off",
  },
  {
    id: "source-external",
    name: "Desk cables",
    spokenName: "External power, the cables from the desk",
    isSet: ({ power }) => power.externalPower,
    read: ({ power }) => onOrOff(power.externalPower),
    on: "external-on",
    off: "external-off",
  },
  {
    id: "source-auxiliary",
    name: "APU",
    spokenName: "Auxiliary power unit",
    isSet: ({ power }) => power.auxiliaryPower,
    read: readAuxiliary,
    on: "auxiliary-on",
    off: "auxiliary-off",
  },
];

const THIRD = (CONTROLS.width - 2 * CONTROLS.gap) / 3;

const sourceTile = (
  { id, name, spokenName, isSet, read, on, off }: Source,
  index: number,
): Tile => {
  const status = readStatus();
  const box = boxAt(0, 68, TILE.height, THIRD);

  return {
    id,
    spoken: `${spokenName}, ${read(status).toLowerCase()}`,
    box: { ...box, x: box.x + index * (THIRD + CONTROLS.gap) },
    text: name,
    value: read(status).toUpperCase(),
    isOn: isSet(status),
    textSize: TILE.textSize,
    isPlain: true,
    activate: () => act(isSet(readStatus()) ? off : on),
  };
};

const generatorWords = (): readonly string[] => {
  const { power } = readStatus();

  return [
    "Generators",
    ...(["left", "right"] as const).map(
      (side, index) =>
        `${index + 1} ${isGeneratorOnLine(power, side) ? "ON LINE" : "OFF"}`,
    ),
  ];
};

/** What opens, what feeds the jet, and what stands as it is. */
export const systems: Group = {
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
      ...SOURCES.map((source, index) => sourceTile(source, index)),
    ];
  },
  sliders: [],
  message: () => usePower.getState().message,
  line: { box: boxAt(0, 130, 30, CONTROLS.width), read: generatorWords },
  note: {
    title: "Landing gear",
    value: "DOWN",
    reason: "It stays down: the jet stands on it.",
    box: boxAt(0, 162, 60, CONTROLS.width),
  },
};
