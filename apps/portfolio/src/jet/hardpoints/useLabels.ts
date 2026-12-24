import { create } from "zustand";
import type { HardpointId } from "./hardpoints";
import type { LabelPlace } from "./labelLayout";

/** What a label names: a hardpoint, or the bay while its doors hide them. */
export type LabelId = HardpointId | "bay";

type LabelsState = {
  /** Where the labels stand, once the camera is there */
  places: readonly LabelPlace[];
  /** The hardpoint whose store is being chosen */
  choosing: HardpointId | null;
  /** Whether the settings are there, for the labels to keep clear of them */
  arePanelsThere: boolean;
  place: (places: readonly LabelPlace[]) => void;
  choose: (id: HardpointId | null) => void;
  reportPanels: (arePanelsThere: boolean) => void;
};

/** The hardpoints' names over the jet, and the one being changed. */
export const useLabels = create<LabelsState>()((set) => ({
  places: [],
  choosing: null,
  arePanelsThere: false,
  place: (places) => set({ places }),
  choose: (choosing) => set({ choosing }),
  reportPanels: (arePanelsThere) => set({ arePanelsThere }),
}));

/** The element the scene moves the end of, for a label. */
export const lineId = (id: string): string => `hardpoint-line-${id}`;
export const markId = (id: string): string => `hardpoint-mark-${id}`;

/** Whether a label has no room for the word "missile". */
export const isNarrow = (windowWidth: number): boolean => windowWidth <= 800;

/** A label's size: narrower on a phone, where the jet needs the room. */
export const labelSizeFor = (windowWidth: number) =>
  isNarrow(windowWidth)
    ? { width: 120, height: 44 }
    : { width: 172, height: 44 };
