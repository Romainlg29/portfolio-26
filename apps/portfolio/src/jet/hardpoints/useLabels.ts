import { create } from "zustand";
import type { HardpointId } from "./hardpoints";

/** What a marker stands for: a hardpoint, or the bay while its doors hide them. */
export type LabelId = HardpointId | "bay";

type LabelsState = {
  /** The hardpoint whose store is being chosen */
  choosing: HardpointId | null;
  /** Whether the page has the markers, for the scene to place them */
  areLabelsThere: boolean;
  choose: (id: HardpointId | null) => void;
  reportLabels: (areLabelsThere: boolean) => void;
};

/** The hardpoints' markers on the jet, and the one being changed. */
export const useLabels = create<LabelsState>()((set) => ({
  choosing: null,
  areLabelsThere: false,
  choose: (choosing) => set({ choosing }),
  reportLabels: (areLabelsThere) => set({ areLabelsThere }),
}));

/** The element the scene moves to what it marks. */
export const markerId = (id: LabelId): string => `hardpoint-${id}`;
