import { useAreEnginesOn } from "@/jet/power";

/** What the red button does next: it says so before it is pressed. */
export const useButtonName = (): string =>
  useAreEnginesOn() ? "Stop the engines" : "Start the engines";
