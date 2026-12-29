import { create } from "zustand";
import { isInVr } from "../vr/useVr";

/**
 * What the picture can do without, in the order that it comes in: what costs the
 * graphics card least is first, and what is missed least is last.
 */
export const EXTRAS = ["spray", "highTrails", "wingVapour", "glass"] as const;

export type Extra = (typeof EXTRAS)[number];

/** For how many of them there is room: see `Extras`. */
export const useExtras = create<{ level: number }>()(() => ({ level: 0 }));

/**
 * Whether there is room for one now. In VR nothing judges by this, but `Savings`.
 * @hot
 */
export const hasExtra = (extra: Extra): boolean =>
  isInVr() || useExtras.getState().level > EXTRAS.indexOf(extra);

/** Whether a device may ever have one: if not, it is not even made. */
export const canHaveExtra = (
  extra: Extra,
  { mostExtras }: { mostExtras: number },
): boolean => mostExtras > EXTRAS.indexOf(extra);

/** Told only when it changes, which is a few times in a visit. */
export const tellExtras = (level: number): void => {
  useExtras.setState({ level });
};
