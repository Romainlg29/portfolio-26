import { type EnginePhases, type EngineSide, isTurning } from "../engines";
import {
  isAuxiliaryRunning,
  isGeneratorOnLine,
  type PowerState,
} from "./powerModel";

/** All that the procedures read of the jet. */
export type PowerStatus = {
  power: PowerState;
  phases: EnginePhases;
  /** Where the lever is, 0 to 1.1 */
  throttle: number;
};

/** What a hand, or the automatic sequence, does to the jet's power. */
export type PowerAction =
  | "battery-on"
  | "battery-off"
  | "external-on"
  | "external-off"
  | "auxiliary-on"
  | "auxiliary-off"
  | "master-on"
  | "master-off"
  | "ignition-on"
  | "ignition-off"
  | "control-primary"
  | "control-secondary"
  | "boost-on"
  | "boost-off"
  | "left-generator-on"
  | "left-generator-off"
  | "right-generator-on"
  | "right-generator-off"
  | "left-on"
  | "left-off"
  | "right-on"
  | "right-off"
  | "throttle-idle"
  | "engines-off";

export type ChecklistId = "start" | "shutdown";

export type ChecklistItem = {
  id: string;
  name: string;
  /** How it stands now, in a word or two */
  read: (status: PowerStatus) => string;
  isDone: (status: PowerStatus) => boolean;
  /** What a press on it does */
  action: PowerAction;
};

/** One engine, in a word. */
export const readEngine = ({ phases }: PowerStatus, side: EngineSide): string =>
  PHASE_WORDS[phases[side]];

const areBothRunning = ({ phases }: PowerStatus): boolean =>
  phases.left === "running" && phases.right === "running";

const areBothStill = ({ phases }: PowerStatus): boolean =>
  !isTurning(phases.left) && !isTurning(phases.right);

const PHASE_WORDS = {
  off: "Off",
  starting: "Starting",
  running: "Running",
  stopping: "Stopping",
} as const;

export const onOrOff = (isSet: boolean): string => (isSet ? "On" : "Off");

/** The small turbine, with how far it has run up on its way. */
export const readAuxiliary = ({ power }: PowerStatus): string => {
  if (isAuxiliaryRunning(power)) return "Running";
  if (power.auxiliaryShare === 0) return "Off";

  return `${Math.round(power.auxiliaryShare * 10) * 10} %`;
};

const areGeneratorsOnLine = ({ power }: PowerStatus): boolean =>
  isGeneratorOnLine(power, "left") && isGeneratorOnLine(power, "right");

const readGroundPower = (status: PowerStatus): string => {
  if (status.power.externalPower) return "On";

  return areGeneratorsOnLine(status) ? "Not needed" : "Off";
};

/** The desk's cable, or what is missing for the jet to live without it. */
const readCable = (status: PowerStatus): string => {
  if (status.power.externalPower) return "Plugged in";
  if (areGeneratorsOnLine(status)) return "Unplugged";

  const isOneOnLine =
    isGeneratorOnLine(status.power, "left") ||
    isGeneratorOnLine(status.power, "right");

  return isOneOnLine ? "1 generator" : "No generator";
};

const START: readonly ChecklistItem[] = [
  {
    id: "external",
    name: "External power",
    read: readGroundPower,
    // The jet is parked on the desk's cables, and needs them until its own
    // generators carry it
    isDone: (status) =>
      status.power.externalPower || areGeneratorsOnLine(status),
    action: "external-on",
  },
  {
    id: "battery",
    name: "Battery",
    read: ({ power }) => onOrOff(power.battery),
    isDone: ({ power }) => power.battery,
    action: "battery-on",
  },
  {
    id: "auxiliary",
    name: "APU",
    read: readAuxiliary,
    // Its work is done once both engines run, by whatever air
    isDone: (status) =>
      isAuxiliaryRunning(status.power) || areBothRunning(status),
    action: "auxiliary-on",
  },
  {
    id: "master",
    name: "Engine master",
    read: ({ power }) => onOrOff(power.engineMaster),
    isDone: ({ power }) => power.engineMaster,
    action: "master-on",
  },
  {
    id: "left",
    name: "Engine 1",
    read: ({ phases }) => PHASE_WORDS[phases.left],
    isDone: ({ phases }) => phases.left === "running",
    action: "left-on",
  },
  {
    id: "right",
    name: "Engine 2",
    read: ({ phases }) => PHASE_WORDS[phases.right],
    isDone: ({ phases }) => phases.right === "running",
    action: "right-on",
  },
  {
    id: "unplug",
    name: "Unplug power",
    read: readCable,
    isDone: (status) =>
      !status.power.externalPower && areGeneratorsOnLine(status),
    action: "external-off",
  },
];

const SHUTDOWN: readonly ChecklistItem[] = [
  {
    id: "throttle",
    name: "Throttle",
    read: ({ throttle }) =>
      throttle === 0 ? "Idle" : `${Math.round(throttle * 100)} %`,
    isDone: ({ throttle }) => throttle === 0,
    action: "throttle-idle",
  },
  {
    id: "engines",
    name: "Engines",
    read: ({ phases }) =>
      PHASE_WORDS[isTurning(phases.left) ? phases.left : phases.right],
    isDone: areBothStill,
    action: "engines-off",
  },
  {
    id: "auxiliary",
    name: "APU",
    read: readAuxiliary,
    isDone: ({ power }) => !power.auxiliaryPower,
    action: "auxiliary-off",
  },
  {
    id: "battery",
    name: "Battery",
    read: ({ power }) => onOrOff(power.battery),
    isDone: ({ power }) => !power.battery,
    action: "battery-off",
  },
];

/** The two procedures, each in the order a pilot reads it. */
export const checklists: Readonly<
  Record<ChecklistId, readonly ChecklistItem[]>
> = { start: START, shutdown: SHUTDOWN };

/** The first item that is not as it should be, or null once all are. */
export const nextItem = (
  id: ChecklistId,
  status: PowerStatus,
): ChecklistItem | null =>
  checklists[id].find((item) => !item.isDone(status)) ?? null;
