import { useThree } from "@react-three/fiber";
import { useCallback, useEffect } from "react";
import type { Console } from "./Console";
import type { Region } from "./regions";
import type { ScreenMaterial } from "./ScreenMaterial";

/**
 * The cursor on a console being read: a hand on what can be pressed, and the
 * console's own dot on the rest. It stays right as what is under it scrolls,
 * and the window has its own back once the console is left.
 * @returns What to call for a move over a region, or over none
 */
export const useConsoleCursor = (
  screen: Console,
  material: ScreenMaterial,
  isOpen: boolean,
) => {
  const canvas = useThree((state) => state.renderer.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const point = useCallback(
    (region: Region | null) => {
      canvas.style.cursor = region === null ? "none" : "pointer";
      material.isPointerLit.value = region === null ? 1 : 0;
    },
    [canvas, material],
  );

  useEffect(() => {
    screen.onHover = point;

    return () => {
      screen.onHover = null;
      screen.hover(null);
      material.hidePointer();
      canvas.style.cursor = "";
      invalidate();
    };
  }, [screen, material, isOpen, point, canvas, invalidate]);

  return point;
};
