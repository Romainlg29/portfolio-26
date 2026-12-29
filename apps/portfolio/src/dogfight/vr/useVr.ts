import type { PerspectiveCamera, Scene } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { create } from "zustand";

/** A picture in the cockpit of what is seen from elsewhere. */
export type VrPicture = { camera: PerspectiveCamera; pixels: number };

/** Where what is seen from outside the jet is shown: see `Cinema`. */
export type VrCinema = {
  readonly camera: PerspectiveCamera;
  readonly isOn: boolean;
  show: (isOn: boolean) => void;
  draw: (
    renderer: WebGPURenderer,
    scene: Scene,
    eyes: PerspectiveCamera,
  ) => void;
};

type Vr = {
  /** Has the headset show the fight, once what it takes is there */
  enter: (() => Promise<void>) | null;
  /** Whether what it takes is being made */
  isPreparing: boolean;
  /** From the press until the headset gives the page back */
  isOpen: boolean;
  /** Whether the headset has its picture: it comes a while after the press */
  isShown: boolean;
  hasFailed: boolean;
  /** For the land to be fine there too, while there is one */
  picture: VrPicture | null;
  /** The screen before the wearer, while a headset is worn */
  cinema: VrCinema | null;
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
  isPreparing: false,
  isOpen: false,
  isShown: false,
  hasFailed: false,
  picture: null,
  cinema: null,
  framesPerSecond: 0,
  center: nothing,
  leave: nothing,
}));

/** @hot */
export const isInVr = (): boolean => useVr.getState().isOpen;
