import { create } from "zustand";

/** What the jet's weight on its wheels keeps from working. */
export type InterlockName =
  | "radar"
  | "jammer"
  | "warning"
  | "measures"
  | "laser";

export type Interlock = {
  /** On a screen, five letters at most */
  code: string;
  name: string;
  /** How it stands while it is held, on a screen and in words */
  state: string;
  spokenState: string;
  /** What it may not do, on a screen and in words */
  inhibits: string;
  spokenInhibits: string;
};

/**
 * People stand round a parked jet: nothing of it radiates, burns or fires. The
 * infrared is not among them, as it only takes heat in.
 */
export const INTERLOCKS: Readonly<Record<InterlockName, Interlock>> = {
  radar: {
    code: "RADAR",
    name: "Radar",
    state: "STBY",
    spokenState: "on standby",
    inhibits: "RADIATE INHIBITED",
    spokenInhibits: "radiate inhibited",
  },
  jammer: {
    code: "ECM",
    name: "Jammer",
    state: "STBY",
    spokenState: "on standby",
    inhibits: "RADIATE INHIBITED",
    spokenInhibits: "radiate inhibited",
  },
  // It radiates nothing: it is off as its alarms mean nothing on the ground
  warning: {
    code: "RWR",
    name: "Radar warning receiver",
    state: "OFF",
    spokenState: "off",
    inhibits: "ALERTS OFF",
    spokenInhibits: "alerts off",
  },
  measures: {
    code: "CMDS",
    name: "Chaff and flares",
    state: "SAFE",
    spokenState: "safe",
    inhibits: "RELEASE INHIBITED",
    spokenInhibits: "release inhibited",
  },
  laser: {
    code: "LASER",
    name: "Laser",
    state: "SAFE",
    spokenState: "safe",
    inhibits: "FIRING INHIBITED",
    spokenInhibits: "firing inhibited",
  },
};

/**
 * The switch in the gear's legs that all of them hang on. The jet stands in
 * its hangar: only a flight would lift it.
 */
export const useWeightOnWheels = create<{ isOnWheels: boolean }>()(() => ({
  isOnWheels: true,
}));

export const isOnWheels = (): boolean =>
  useWeightOnWheels.getState().isOnWheels;

/** Why something does not work now, in words, or null when it may. */
export const whyInhibited = (
  interlock: InterlockName,
  /** When one switch of several asks */
  name = INTERLOCKS[interlock].name,
): string | null => {
  const { spokenState, spokenInhibits } = INTERLOCKS[interlock];

  return isOnWheels()
    ? `${name} ${spokenState}: weight on wheels, ${spokenInhibits}`
    : null;
};
