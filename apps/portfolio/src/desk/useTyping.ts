import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { playCue } from "@/sound/cues";
import { KEYBOARD_AT } from "@/sound/places";
import type { KeyboardRig } from "./KeyboardRig";
import { onTap, TAP_MILLISECONDS } from "./taps";

/**
 * Presses the desk's keys as the visitor types and taps, while they are at the
 * computer, and lets go of them all as they leave it.
 */
export const useTyping = (rig: KeyboardRig, isAtComputer: boolean): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (!isAtComputer) return;

    const press = (code: string) => {
      if (!rig.press(code)) return;

      playCue("key", KEYBOARD_AT);
      invalidate();
    };
    const onKeyDown = ({ code, repeat }: KeyboardEvent) => {
      if (!repeat) press(code);
    };
    const onKeyUp = ({ code }: KeyboardEvent) => {
      rig.release(code);
      invalidate();
    };
    const onBlur = () => {
      rig.releaseAll();
      invalidate();
    };
    const stopTaps = onTap((code) => {
      press(code);
      setTimeout(() => {
        rig.release(code);
        invalidate();
      }, TAP_MILLISECONDS);
    });

    addEventListener("keydown", onKeyDown);
    addEventListener("keyup", onKeyUp);
    addEventListener("blur", onBlur);

    return () => {
      onBlur();
      stopTaps();
      removeEventListener("keydown", onKeyDown);
      removeEventListener("keyup", onKeyUp);
      removeEventListener("blur", onBlur);
    };
  }, [rig, isAtComputer, invalidate]);
};
