import type { PerspectiveCamera } from "three";
import { create } from "zustand";

/** A picture in the cockpit of what is seen from elsewhere. */
export type VrPicture = { camera: PerspectiveCamera; pixels: number };

type Vr = {
  /** Has the headset show the fight, once what it takes is there */
  enter: (() => Promise<void>) | null;
  /** From the press until the headset gives the page back */
  isOpen: boolean;
  hasFailed: boolean;
  /** For the land to be fine there too, while there is one */
  picture: VrPicture | null;
  framesPerSecond: number;
  /** Has the way the wearer looks be ahead */
  center: () => void;
  /** Gives the page back */
  leave: () => void;
};

const nothing = (): void => {};

/** Whether the fight is seen in a headset. What does that is only fetched there. */
export const useVr = create<Vr>()(() => ({
  enter: null,
  isOpen: false,
  hasFailed: false,
  picture: null,
  framesPerSecond: 0,
  center: nothing,
  leave: nothing,
}));

/** @hot */
export const isInVr = (): boolean => useVr.getState().isOpen;
