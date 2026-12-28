import { isHeadset } from "@/quality/isHeadset";
import { isCalm } from "@/scene/isCalm";
import { useControls } from "../input/useControls";
import { TickRun } from "./TickRun";
import { Vibrator } from "./Vibrator";

const isTouched = (): boolean =>
  typeof matchMedia === "function" &&
  matchMedia("(pointer: coarse)").matches &&
  !isHeadset();

/** Whether the page can have it vibrate: an iPhone lets no page do so. */
export const canVibrate = (): boolean =>
  typeof navigator !== "undefined" && "vibrate" in navigator && isTouched();

/**
 * Whether there is a switch of the system's own, which has an iPhone tick as it
 * flips. It is all that one gives a page.
 */
export const canTick = (): boolean =>
  typeof HTMLInputElement !== "undefined" &&
  "switch" in HTMLInputElement.prototype &&
  navigator.userAgent.includes("iPhone") &&
  !canVibrate() &&
  isTouched();

/** As the visitor chose, or else as their system asks for less motion or not. */
export const isVibrationOn = (
  isChosen: boolean | null = useControls.getState().isVibrationOn,
): boolean => isChosen ?? !isCalm();

const run = new TickRun();

/** Whether an iPhone is to tick now. Asking takes the tick. */
export const takeTick = (milliseconds: number): boolean =>
  run.take(milliseconds);

export const vibrator = new Vibrator((pattern) => {
  if (canVibrate()) navigator.vibrate(pattern);
  else run.play(pattern === 0 ? [] : [pattern].flat(), performance.now());
});

export const canFeel = (): boolean => canVibrate() || canTick();

/** A key goes down under a thumb. */
export const feelPress = (): void => {
  if (canFeel() && isVibrationOn()) {
    vibrator.feel("press", performance.now());
  }
};
