import type { EngineSide } from "../../engines";
import {
  act,
  hasPower,
  isAuxiliaryRunning,
  isGeneratorOnLine,
  nextItem,
  onOrOff,
  type PowerAction,
  type PowerStatus,
  readAuxiliary,
  readEngine,
  readStatus,
  type StartSwitch,
  usePower,
  wrongSwitch,
} from "../../power";
import type { ControlId } from "../controls";
import { pointOut } from "../pointOut";
import { say } from "../useCockpit";

export type NodeId =
  | "external"
  | "battery"
  | "auxiliary"
  | "master"
  | "left"
  | "right"
  | "left-generator"
  | "right-generator";

/** A part of the jet's power that a press switches. */
export type PowerNode = {
  id: NodeId;
  name: string;
  read: (status: PowerStatus) => string;
  /** Whether it gives what comes after it something */
  isLive: (status: PowerStatus) => boolean;
  /** Whether its switch is on, for a press to turn it the other way */
  isSet: (status: PowerStatus) => boolean;
  on: PowerAction;
  off: PowerAction;
  /** Its switch in the cockpit */
  control: ControlId;
  /** The jet's power as it would be without it */
  without: (status: PowerStatus) => Partial<PowerStatus["power"]>;
};

const isTurned = ({ phases }: PowerStatus, side: EngineSide): boolean =>
  phases[side] === "running" || phases[side] === "starting";

const withoutGenerator = ({ power }: PowerStatus, side: EngineSide) => ({
  generatorShares: { ...power.generatorShares, [side]: 0 },
});

const engine = (side: EngineSide, control: ControlId): PowerNode => ({
  id: side,
  name: side === "left" ? "Engine 1" : "Engine 2",
  read: (status) => readEngine(status, side),
  isLive: ({ phases }) => phases[side] === "running",
  isSet: (status) => isTurned(status, side),
  on: `${side}-on`,
  off: `${side}-off`,
  control,
  without: (status) => withoutGenerator(status, side),
});

const readGenerator = ({ power }: PowerStatus, side: EngineSide): string => {
  if (!power.generatorSwitches[side]) return "Off";

  return isGeneratorOnLine(power, side) ? "On line" : "Waiting";
};

const generator = (side: EngineSide, control: ControlId): PowerNode => ({
  id: `${side}-generator`,
  name: side === "left" ? "Generator 1" : "Generator 2",
  read: (status) => readGenerator(status, side),
  isLive: ({ power }) => isGeneratorOnLine(power, side),
  isSet: ({ power }) => power.generatorSwitches[side],
  on: `${side}-generator-on`,
  off: `${side}-generator-off`,
  control,
  without: (status) => withoutGenerator(status, side),
});

export const NODES: Readonly<Record<NodeId, PowerNode>> = {
  external: {
    id: "external",
    name: "Ground",
    read: ({ power }) => (power.externalPower ? "Plugged in" : "Unplugged"),
    isLive: ({ power }) => power.externalPower,
    isSet: ({ power }) => power.externalPower,
    on: "external-on",
    off: "external-off",
    control: "external-power",
    without: () => ({ externalPower: false }),
  },
  battery: {
    id: "battery",
    name: "Battery",
    read: ({ power }) => onOrOff(power.battery),
    isLive: ({ power }) => power.battery,
    isSet: ({ power }) => power.battery,
    on: "battery-on",
    off: "battery-off",
    control: "battery",
    without: () => ({ battery: false }),
  },
  auxiliary: {
    id: "auxiliary",
    name: "APU",
    read: readAuxiliary,
    isLive: ({ power }) => isAuxiliaryRunning(power),
    isSet: ({ power }) => power.auxiliaryPower,
    on: "auxiliary-on",
    off: "auxiliary-off",
    control: "auxiliary-power",
    without: () => ({ auxiliaryShare: 0 }),
  },
  master: {
    id: "master",
    name: "Master",
    read: ({ power }) => onOrOff(power.engineMaster),
    isLive: ({ power }) => power.engineMaster && hasPower(power),
    isSet: ({ power }) => power.engineMaster,
    on: "master-on",
    off: "master-off",
    control: "engine-master",
    without: () => ({ generatorShares: { left: 0, right: 0 } }),
  },
  left: engine("left", "first-engine"),
  right: engine("right", "second-engine"),
  "left-generator": generator("left", "first-generator"),
  "right-generator": generator("right", "second-generator"),
};

const START_SWITCHES: Readonly<Record<StartSwitch, ControlId>> = {
  ignition: "ignition",
  engineControl: "engine-control",
  fuelBoost: "fuel-boost",
};

/**
 * Throws a part's switch. The last source of power is left on, as the screen
 * it is pressed on would go dark with it: the switch itself still turns it off.
 */
export const pressNode = (id: NodeId): void => {
  const { name, isSet, on, off, control, without } = NODES[id];
  const status = readStatus();

  if (!isSet(status)) {
    const wrong = wrongSwitch(status.power);

    act(on);
    // What keeps an engine from starting is not on the screen
    if (wrong && (id === "left" || id === "right")) {
      pointOut(START_SWITCHES[wrong]);
    }

    return;
  }
  if (!hasPower({ ...status.power, ...without(status) })) {
    say(`${name} is the last power: use its switch`);
    pointOut(control);

    return;
  }
  act(off);
};

const NODE_OF_ITEM: Readonly<Record<string, NodeId>> = {
  external: "external",
  battery: "battery",
  auxiliary: "auxiliary",
  master: "master",
  left: "left",
  right: "right",
  unplug: "external",
};

/** What a start needs next, or null while the jet shuts down or once it runs. */
export const nextNode = (): NodeId | null => {
  const status = readStatus();
  const { power, phases } = status;

  if (usePower.getState().automatic?.id === "shutdown") return null;

  const item = nextItem("start", status);

  if (!item) return null;
  // Unplugged without generators everything goes dark: they come first
  if (item.id === "unplug") {
    if (!power.generatorSwitches.left) return "left-generator";
    if (!power.generatorSwitches.right) return "right-generator";
    // They come on line by themselves
    if (!NODES["left-generator"].isLive(status)) return null;
    if (!NODES["right-generator"].isLive(status)) return null;
  }

  return phases.left === "stopping" || phases.right === "stopping"
    ? null
    : (NODE_OF_ITEM[item.id] ?? null);
};
