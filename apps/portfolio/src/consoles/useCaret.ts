import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { isCalm } from "@/scene/isCalm";
import type { Console } from "./Console";
import type { ScreenMaterial } from "./ScreenMaterial";

const BLINK_MILLISECONDS = 1060;

/**
 * Blinks the prompt's caret on the console being read: the one thing that
 * moves by itself in the hangar, a frame a second, and none in a hidden tab.
 */
export const useCaret = (
  screen: Console,
  material: ScreenMaterial,
  isLit: boolean,
): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (!isLit) return;

    const blink = () => {
      if (document.hidden) return;

      screen.placeCaret(material.caret.value);
      material.isCaretLit.value = 1 - material.isCaretLit.value;
      invalidate();
    };
    const timer = isCalm() ? 0 : setInterval(blink, BLINK_MILLISECONDS);

    blink();

    return () => {
      clearInterval(timer);
      material.isCaretLit.value = 0;
    };
  }, [screen, material, isLit, invalidate]);
};
