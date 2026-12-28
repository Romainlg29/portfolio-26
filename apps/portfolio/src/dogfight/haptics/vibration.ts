import { isHeadset } from "@/quality/isHeadset";
import { isCalm } from "@/scene/isCalm";
import { useControls } from "../input/useControls";
import { Vibrator } from "./Vibrator";

const isTouched = (): boolean =>
  typeof matchMedia === "function" &&
  matchMedia("(pointer: coarse)").matches &&
  !isHeadset();

/** Whether the page can have it vibrate: an iPhone lets no page do so. */
export const canVibrate = (): boolean =>
  typeof navigator !== "undefined" && "vibrate" in navigator && isTouched();

/**
 * Whether a switch of the system's own can be drawn, which ticks under the
 * finger that flips it. It is all that an iPhone gives a page.
 */
export const canTick = (): boolean =>
  typeof HTMLInputElement !== "undefined" &&
  "switch" in HTMLInputElement.prototype &&
  !canVibrate() &&
  isTouched();

/** As the visitor chose, or else as their system asks for less motion or not. */
export const isVibrationOn = (
  isChosen: boolean | null = useControls.getState().isVibrationOn,
): boolean => isChosen ?? !isCalm();

export const vibrator = new Vibrator((pattern) => {
  navigator.vibrate(pattern);
});

/** A key goes down under a thumb. */
export const feelPress = (): void => {
  if (canVibrate() && isVibrationOn()) {
    vibrator.feel("press", performance.now());
  }
};
