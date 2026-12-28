import { create } from "zustand";
import type { Wearer } from "./Wearer";

type HeadsetState = {
  /** Has the headset show the hangar, once what it takes is there */
  enter: (() => Promise<void>) | null;
  /** From the press until the headset gives the page back */
  isOpen: boolean;
  hasFailed: boolean;
  /** Where the visitor is in the hangar, while a headset shows it */
  wearer: Wearer | null;
};

/** Whether the hangar is seen in a headset. What does that is only fetched there. */
export const useHeadset = create<HeadsetState>()(() => ({
  enter: null,
  isOpen: false,
  hasFailed: false,
  wearer: null,
}));

/** Whether the visitor's own head moves the camera, and nothing else may. @hot */
export const isWorn = (): boolean => useHeadset.getState().isOpen;
