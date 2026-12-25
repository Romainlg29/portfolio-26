import { type ThreeEvent, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { hoverOutline, leaveOutline, type OutlineName } from "./outlined";

/**
 * Outlines what the mouse is on, with a hand for the cursor: what to give to
 * what it is on. A touch acts at once, and has nothing to hover.
 */
export const useHoverOutline = (name: OutlineName) => {
  const canvas = useThree((state) => state.renderer.domElement);
  const handlers = useMemo(
    () => ({
      onPointerOver: (event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        if (event.pointerType === "touch") return;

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
