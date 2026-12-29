import { create } from "zustand";

/** The part of the browser's battery that is read. TypeScript has none of it. */
export type Battery = Pick<EventTarget, "addEventListener"> & {
  readonly charging: boolean;
  /** From 0 to 1 */
  readonly level: number;
};

/** From here down, where most phones ask to save it too. */
const LOW_LEVEL = 0.2;
/** Of the finest picture's width and height, what a low battery has at most. */
const SPARING_SHARE = 0.72;

/**
 * Whether the battery is low, and nothing charges it. Only Chrome and what is made
 * of it tell a page. An iPhone never does, but in its Low Power Mode it gives a page
 * 30 frames a second: those are late, and so as little is drawn.
 */
export const useBattery = create<{ isLow: boolean }>()(() => ({
  isLow: false,
}));

/** @hot */
export const isBatteryLow = (): boolean => useBattery.getState().isLow;

/** Has the page know of a battery, now and as it changes. */
export const followBattery = (battery: Battery): void => {
  const read = (): void =>
    useBattery.setState({
      isLow: !battery.charging && battery.level <= LOW_LEVEL,
    });

  battery.addEventListener("levelchange", read);
  battery.addEventListener("chargingchange", read);
  read();
};

let isWatched = false;

/** Begins to ask for the battery, once a visit. */
export const watchBattery = (): void => {
  const host = navigator as { getBattery?: () => Promise<Battery> };

  if (isWatched || !host.getBattery) return;

  isWatched = true;
  // One that is not told is taken for a full one
  host.getBattery().then(followBattery, () => {});
};

/**
 * Device pixels a CSS pixel on a low battery: never less than one for that.
 * @param ratio What the frames would allow
 */
export const sparingRatio = (ratio: number, finest: number): number =>
  Math.min(ratio, Math.max(finest * SPARING_SHARE, 1));
