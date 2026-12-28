import { type ThreeEvent, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { hoverOutline, leaveOutline, type OutlineName } from "./outlined";
import { isTouchDown } from "./touches";

/**
 * Outlines what the mouse or a headset's ray is on, with a hand for the cursor:
 * what to give to what it is on. A finger acts at once, and does not hover.
 */
export const useHoverOutline = (name: OutlineName) => {
  const canvas = useThree((state) => state.renderer.domElement);
  const handlers = useMemo(
    () => ({
      onPointerOver: (event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        if (isTouchDown(event)) return;

        canvas.style.cursor = "pointer";
        hoverOutline(name);
      },
      onPointerOut: () => {
        canvas.style.cursor = "";
        leaveOutline(name);
      },
    }),
    [canvas, name],
  );

  useEffect(() => handlers.onPointerOut, [handlers]);

  return handlers;
};
