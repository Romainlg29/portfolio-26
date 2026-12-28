import type { Vector3 } from "three";
import { create } from "zustand";
import type { HardpointId } from "./hardpoints";

/** What a marker stands for: a hardpoint, or the bay while its doors hide them. */
export type LabelId = HardpointId | "bay";

/** What is marked, and where that is in the hangar. */
export type Anchor = { id: LabelId; at: Vector3 };

type LabelsState = {
  /** The hardpoint whose store is being chosen */
  choosing: HardpointId | null;
  /** Whether the page has the markers, for the scene to place them */
  areLabelsThere: boolean;
  /** What there is to mark now: none unless one stands at the jet */
  anchors: readonly Anchor[];
  choose: (id: HardpointId | null) => void;
  reportLabels: (areLabelsThere: boolean) => void;
};

/** The hardpoints' markers on the jet, and the one being changed. */
export const useLabels = create<LabelsState>()((set) => ({
  choosing: null,
  areLabelsThere: false,
  anchors: [],
  choose: (choosing) => set({ choosing }),
  reportLabels: (areLabelsThere) => set({ areLabelsThere }),
}));

/** The element the scene moves to what it marks. */
export const markerId = (id: LabelId): string => `hardpoint-${id}`;
