import { create } from "zustand";

/**
 * What of the jet its station shows: its nose, under its bay, and three of its
 * tail, from over the wing, abeam of the flames and up the nozzles.
 */
export type JetSide = "front" | "bay" | "rear" | "flames" | "nozzles";

/** Whether a side looks at the engines, where nothing hangs that is chosen. */
export const isAft = (side: JetSide): boolean =>
  side === "rear" || side === "flames" || side === "nozzles";

type JetSideState = {
  side: JetSide;
  lookAt: (side: JetSide) => void;
};

/** The side of the jet the visitor looks at. */
export const useJetSide = create<JetSideState>()((set) => ({
  side: "front",
  lookAt: (side) => set({ side }),
}));
