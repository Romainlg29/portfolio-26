import { create } from "zustand";

/** What of the jet its station shows. */
export type JetSide = "front" | "bay" | "rear";

type JetSideState = {
  side: JetSide;
  lookAt: (side: JetSide) => void;
};

/** The side of the jet the visitor looks at. */
export const useJetSide = create<JetSideState>()((set) => ({
  side: "front",
  lookAt: (side) => set({ side }),
}));
