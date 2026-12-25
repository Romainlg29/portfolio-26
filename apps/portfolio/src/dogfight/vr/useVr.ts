import { create } from "zustand";

type Vr = {
  /** Has the headset show the fight, once what it takes is there */
  enter: (() => Promise<void>) | null;
  /** From the press until the headset gives the page back */
  isOpen: boolean;
  hasFailed: boolean;
};

/** Whether the fight is seen in a headset. What does that is only fetched there. */
export const useVr = create<Vr>()(() => ({
  enter: null,
  isOpen: false,
  hasFailed: false,
}));

/** @hot */
export const isInVr = (): boolean => useVr.getState().isOpen;
