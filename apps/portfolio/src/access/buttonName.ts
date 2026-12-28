import { areEnginesOn, useAreEnginesOn } from "@/jet/power";

const nameFor = (isOn: boolean): string =>
  isOn ? "Stop the engines" : "Start the engines";

/** What the red button does next: it says so before it is pressed. */
export const useButtonName = (): string => nameFor(useAreEnginesOn());

/** The same, for who is no component. */
export const buttonName = (): string => nameFor(areEnginesOn());
