import { create } from "zustand";
import { isCalm } from "@/scene/isCalm";

/** Before the doors in the dark, and then as they open. */
export type DeparturePhase = "dark" | "opening";

type Departure = {
  /** How far one is on the way out, or null while one stays */
  phase: DeparturePhase | null;
  /** What is done once outside */
  arrive: () => void;
};

export const useDeparture = create<Departure>()(() => ({
  phase: null,
  arrive: () => {},
}));

/** Leaves through the doors, for the dogfight behind them. */
export const flyOut = (arrive: () => void): void => {
  if (useDeparture.getState().phase !== null) return;

  if (isCalm()) arrive();
  else useDeparture.setState({ phase: "dark", arrive });
};

/** Everything is as it was, for who comes back to this very page. */
export const stay = (): void => useDeparture.setState({ phase: null });
