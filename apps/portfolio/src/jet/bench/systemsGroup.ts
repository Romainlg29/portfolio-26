import {
  act,
  isGeneratorOnLine,
  onOrOff,
  type PowerAction,
  type PowerStatus,
  readAuxiliary,
  readStatus,
} from "../power";
import { useJetSettings } from "../settings";
import { rowBox } from "./benchLayout";
import { lastMessage } from "./engineGroups";
import type { Control, Group } from "./group";

const openingRow = (
  { id, name, isOpen }: { id: string; name: string; isOpen: boolean },
  column: 0 | 1,
  activate: () => void,
): Control => ({
  id,
  shape: "row",
  spoken: `${isOpen ? "Shut" : "Open"} the ${name.toLowerCase()}, now ${isOpen ? "open" : "shut"}`,
  box: rowBox(column, 0),
  text: name,
  value: isOpen ? "Open" : "Shut",
  isOn: isOpen,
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

/** After what opens, two a row. */
const sourceRow = (
  { id, name, spokenName, isSet, read, on, off }: Source,
  index: number,
): Control => {
  const status = readStatus();
  const state = read(status);

  return {
    id,
    shape: "row",
    spoken: `${spokenName}, ${state.toLowerCase()}`,
    box: rowBox(index % 2 === 0 ? 0 : 1, 1 + Math.floor(index / 2)),
    text: name,
    value: state,
    isOn: isSet(status),
    activate: () => act(isSet(readStatus()) ? off : on),
  };
};

/** Both in a word, or the only one that feeds the jet. */
const readGenerators = (): string => {
  const { power } = readStatus();
  const isFirst = isGeneratorOnLine(power, "left");
  const isSecond = isGeneratorOnLine(power, "right");

  if (isFirst && isSecond) return "On";
  if (isFirst || isSecond) return isFirst ? "1 only" : "2 only";

  return "Off";
};

/** What opens, and what feeds the jet. */
export const systems: Group = {
  id: "systems",
  name: "Systems",
  controls: () => {
    const { isCanopyOpen, isBayOpen, toggleCanopy, toggleBay } =
      useJetSettings.getState();

    return [
      openingRow(
        { id: "canopy", name: "Canopy", isOpen: isCanopyOpen },
        0,
        toggleCanopy,
      ),
      openingRow(
        { id: "bay", name: "Weapon bay", isOpen: isBayOpen },
        1,
        toggleBay,
      ),
      ...SOURCES.map((source, index) => sourceRow(source, index)),
    ];
  },
  sliders: [],
  message: lastMessage,
  reading: { name: "Generators", box: rowBox(1, 2), read: readGenerators },
};
