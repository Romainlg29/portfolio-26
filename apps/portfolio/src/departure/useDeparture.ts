import { create } from "zustand";
import { isCalm } from "@/scene/isCalm";

const DOGFIGHT = "/dogfight/?from=hangar";

/** Before the doors in the dark, and then as they open. */
export type DeparturePhase = "dark" | "opening";

/** How far one is on the way out, or null while one stays. */
export const useDeparture = create<{ phase: DeparturePhase | null }>()(() => ({
  phase: null,
}));

export const goToDogfight = (): void => location.assign(DOGFIGHT);

/** Leaves through the doors, for the dogfight behind them. */
export const flyOut = (): void => {
  if (useDeparture.getState().phase !== null) return;

  if (isCalm()) goToDogfight();
  else useDeparture.setState({ phase: "dark" });
};

/** Everything is as it was, for who comes back to this very page. */
export const stay = (): void => useDeparture.setState({ phase: null });
